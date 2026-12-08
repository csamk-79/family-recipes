import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

// ======= PASTE YOUR SUPABASE DETAILS HERE (Project Settings > API Keys) =======
const SUPABASE_URL = "https://umlhppbviurxugvkvnsb.supabase.co";
const SUPABASE_KEY = "sb_publishable_mOaiP39Odmea9DaEhRKg7A_kwhC4rJE";
// ==============================================================================

/* ---------------- helpers ---------------- */
const $ = (s, el = document) => el.querySelector(s);
const app = $("#app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isHeading = (s) => /^#/.test(s);
const headingText = (s) => s.replace(/^#+\s*/, "");
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
const linkify = (text) => esc(text).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); }

function toast(msg, ms = 2800) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
function ask(msg, ok = "OK", cancel = "Cancel") {
  return new Promise((resolve) => {
    const d = document.createElement("div");
    d.className = "modal";
    d.innerHTML = `<div class="box"><p>${esc(msg)}</p><div class="row">
      <button class="btn ghost" data-v="0">${esc(cancel)}</button><button class="btn" data-v="1">${esc(ok)}</button></div></div>`;
    d.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; d.remove(); resolve(b.dataset.v === "1"); });
    document.body.append(d);
  });
}

// Text box <-> list. Lines starting with # are headings.
function linesToList(text, kind) {
  return String(text || "").split("\n").map((s) => s.trim()).filter(Boolean).map((s) => {
    if (isHeading(s)) return "# " + headingText(s);
    if (kind === "steps") s = s.replace(/^(step\s*)?\d+\s*[.):-]\s+/i, "");
    s = s.replace(/^[▢☐□•*]\s*/, "");
    if (kind === "ingredients") s = s.replace(/^-\s+/, "");
    return s;
  }).filter(Boolean);
}
const listToLines = (arr) => (arr || []).join("\n");

// iPhone home-screen icon (iPhones need a PNG, so draw one)
(function appleIcon() {
  try {
    const c = document.createElement("canvas"); c.width = c.height = 180;
    const x = c.getContext("2d");
    x.fillStyle = "#c0583a"; x.fillRect(0, 0, 180, 180);
    x.font = '112px "Apple Color Emoji","Noto Color Emoji","Segoe UI Emoji",sans-serif';
    x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("🍲", 90, 100);
    const l = document.createElement("link"); l.rel = "apple-touch-icon"; l.href = c.toDataURL("image/png");
    document.head.append(l);
  } catch {}
})();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

/* ---------------- state ---------------- */
const state = { session: null, me: null, names: {}, recipes: [], view: null, currentId: null, search: "", channel: null };
let sb = null;

function sortRecipes() { state.recipes.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" })); }
function findRecipe(id) { return state.recipes.find((r) => r.id === id); }
function upsertLocal(row) {
  const i = state.recipes.findIndex((r) => r.id === row.id);
  if (i >= 0) state.recipes[i] = row; else state.recipes.push(row);
  sortRecipes();
}
function saveCache() { store.set("cache", { uid: state.session?.user?.id, me: state.me, names: state.names, recipes: state.recipes }); }
function loadCache() {
  const c = store.get("cache");
  if (c && c.uid === state.session?.user?.id) { state.me = c.me; state.names = c.names || {}; state.recipes = c.recipes || []; return true; }
  return false;
}
const nameOf = (uid) => state.names[uid] || "Someone";

/* ---------------- data ---------------- */
async function loadAll() {
  const [p, r] = await Promise.all([
    sb.from("profiles").select("id, display_name"),
    sb.from("recipes").select("*"),
  ]);
  if (p.error) throw p.error;
  if (r.error) throw r.error;
  state.names = Object.fromEntries(p.data.map((x) => [x.id, x.display_name]));
  state.me = p.data.find((x) => x.id === state.session.user.id) || null;
  state.recipes = r.data;
  sortRecipes();
  saveCache();
}

function subscribe() {
  if (state.channel) return;
  state.channel = sb.channel("recipes-live")
    .on("postgres_changes", { event: "*", schema: "public", table: "recipes" }, (payload) => {
      if (payload.eventType === "DELETE") state.recipes = state.recipes.filter((x) => x.id !== payload.old.id);
      else upsertLocal(payload.new);
      saveCache();
      dataChanged(payload.new?.id || payload.old?.id, payload.eventType);
    })
    .subscribe();
}

async function refresh() {
  if (!sb || !state.session || !navigator.onLine) return;
  try { await loadAll(); dataChanged(null); } catch {}
}

// Update what's on screen when data changes — never wipe a form someone is typing in.
function dataChanged(id, kind) {
  if (state.view === "list") fillList();
  else if (state.view === "cook" && (!id || id === state.currentId)) {
    const r = findRecipe(state.currentId);
    if (!r) { toast("This recipe was deleted."); go("#/", true); }
    else { const y = scrollY; renderCook(r); scrollTo(0, y); }
  } else if (state.view === "edit" && id && id === state.currentId && kind !== "INSERT") {
    const b = $("#changedBanner");
    if (b) b.hidden = false;
  }
}

/* ---------------- routing ---------------- */
function go(h, replace = false) {
  if (replace) { history.replaceState(null, "", h); route(); }
  else location.hash = h;
}
window.addEventListener("hashchange", route);

function route() {
  const parts = (location.hash.slice(1) || "/").split("/").filter(Boolean);
  const next = !state.session ? "login" : !state.me ? "name"
    : parts[0] === "new" ? "edit"
    : parts[0] === "r" && parts[2] === "edit" ? "edit"
    : parts[0] === "r" ? "cook" : "list";
  if (next !== "cook") keepAwake(false);
  scrollTo(0, 0);
  if (next === "login") return renderLogin();
  if (next === "name") return renderName();
  if (next === "list") return renderList();
  if (parts[0] === "new") return renderEdit(null);
  const r = findRecipe(parts[1]);
  if (!r) { app.innerHTML = `<div class="wrap center"><p class="empty">That recipe isn't here anymore.</p><a class="btn" href="#/">Back to recipes</a></div>`; state.view = "missing"; return; }
  return next === "edit" ? renderEdit(r) : renderCook(r);
}

/* ---------------- screens ---------------- */
function renderLogin() {
  state.view = "login";
  app.innerHTML = `<div class="wrap center">
    <div class="logo">🍲</div><h1 style="text-align:center;margin:6px 0 24px">Family Recipes</h1>
    <form id="f">
      <label class="field"><span>Email</span><input name="email" type="email" autocomplete="username" required></label>
      <label class="field"><span>Password</span><input name="password" type="password" autocomplete="current-password" required></label>
      <button class="btn full">Sign in</button>
      <p class="status err" id="err"></p>
    </form></div>`;
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, btn = f.querySelector("button");
    btn.disabled = true; btn.textContent = "Signing in…"; $("#err").textContent = "";
    const { data, error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
    if (error) {
      btn.disabled = false; btn.textContent = "Sign in";
      $("#err").textContent = navigator.onLine ? "That email and password didn't work. Try again." : "You're offline. Connect to sign in.";
      return;
    }
    state.session = data.session;
    await boot();
  });
}

function renderName() {
  state.view = "name";
  app.innerHTML = `<div class="wrap center">
    <div class="logo">👋</div><h1 style="text-align:center;margin:6px 0 8px">Welcome!</h1>
    <p style="text-align:center;color:var(--muted);margin:0 0 24px">What should the family see as your name?</p>
    <form id="f">
      <label class="field"><span>Your name</span><input name="n" value="${esc(state.me?.display_name || "")}" maxlength="30" required placeholder="e.g. Mom, Grandpa, Katie"></label>
      <button class="btn full">Continue</button><p class="status err" id="err"></p>
    </form></div>`;
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const n = e.target.n.value.trim(); if (!n) return;
    const { data, error } = await sb.from("profiles").upsert({ id: state.session.user.id, display_name: n }).select().single();
    if (error) { $("#err").textContent = "Couldn't save your name. Check your connection and try again."; return; }
    state.me = data; state.names[data.id] = data.display_name; saveCache();
    go("#/", true);
  });
}

function renderList() {
  state.view = "list"; state.currentId = null;
  app.innerHTML = `
    <header class="top"><h1>🍲 Family Recipes</h1><button class="iconbtn" id="reload" aria-label="Refresh">↻</button></header>
    <div class="wrap">
      <input class="search" id="q" type="search" placeholder="Search recipes or ingredients" value="${esc(state.search)}">
      <div id="items"></div>
      <div class="foot">Signed in as <b>${esc(state.me?.display_name)}</b><br>
        <button id="rename">Change my name</button> · <button id="out">Sign out</button></div>
    </div>
    <a class="btn fab" href="#/new">＋ Add recipe</a>`;
  fillList();
  $("#q").addEventListener("input", (e) => { state.search = e.target.value; fillList(); });
  $("#reload").addEventListener("click", async () => { await refresh(); toast(navigator.onLine ? "Up to date" : "You're offline"); });
  $("#rename").addEventListener("click", renderName);
  $("#out").addEventListener("click", async () => {
    if (!(await ask("Sign out of Family Recipes on this phone?", "Sign out"))) return;
    await sb.auth.signOut();
  });
}

function fillList() {
  const box = $("#items"); if (!box) return;
  const q = state.search.trim().toLowerCase();
  const list = !q ? state.recipes : state.recipes.filter((r) =>
    r.title.toLowerCase().includes(q) || (r.ingredients || []).some((i) => i.toLowerCase().includes(q)));
  if (!state.recipes.length) { box.innerHTML = `<div class="empty">No recipes yet.<br>Tap <b>＋ Add recipe</b> to add the first one!</div>`; return; }
  if (!list.length) { box.innerHTML = `<div class="empty">Nothing matches “${esc(state.search)}”.</div>`; return; }
  box.innerHTML = list.map((r) => `<a class="card" href="#/r/${r.id}">
      <div class="t">${esc(r.title)}</div>
      <div class="m">Added by ${esc(nameOf(r.created_by))}${r.source_url ? " · 🔗 from a website" : ""}${r.total_time ? " · " + esc(r.total_time) : ""}</div>
    </a>`).join("");
}

/* ----- Cooking mode ----- */
function checksFor(r) {
  const sig = hash(listToLines(r.steps));
  const c = store.get("checks:" + r.id);
  return c && c.sig === sig ? new Set(c.done) : new Set();
}
function saveChecks(r, set) { store.set("checks:" + r.id, { sig: hash(listToLines(r.steps)), done: [...set] }); }

function renderCook(r) {
  state.view = "cook"; state.currentId = r.id;
  const checks = checksFor(r);
  const steps = r.steps || [], ings = r.ingredients || [];
  let n = 0;
  const total = steps.filter((s) => !isHeading(s)).length;
  const doneCount = steps.filter((s, i) => !isHeading(s) && checks.has(i)).length;
  const src = safeUrl(r.source_url), img = safeUrl(r.image_url);
  const awake = store.get("keepAwake", true);

  app.innerHTML = `
    <header class="top"><button class="iconbtn" id="back">‹ Back</button><h1></h1><a class="iconbtn" href="#/r/${r.id}/edit">Edit</a></header>
    <div class="wrap">
      ${img ? `<img class="hero" src="${esc(img)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}
      <h1 style="margin:0 0 4px;font-size:26px">${esc(r.title)}</h1>
      <p class="meta">Added by ${esc(nameOf(r.created_by))}</p>
      <div class="chips">
        ${r.servings ? `<span class="chip">🍽 ${esc(r.servings)}</span>` : ""}
        ${r.total_time ? `<span class="chip">⏱ ${esc(r.total_time)}</span>` : ""}
      </div>
      ${src ? `<a class="btn ghost full" href="${esc(src)}" target="_blank" rel="noopener">Open original website ↗</a>` : ""}

      ${ings.length ? `<h2 class="sec">Ingredients</h2>${renderIngredients(ings)}` : ""}

      <h2 class="sec">Steps</h2>
      ${total ? `<div class="progress"><span id="pc">${doneCount} of ${total} done</span><div class="bar"><i id="pb" style="width:${(doneCount / total) * 100}%"></i></div></div>` : `<p class="meta">No steps yet — tap Edit to add them.</p>`}
      <div id="steps">${steps.map((s, i) => isHeading(s)
        ? `<h3 class="sub">${esc(headingText(s))}</h3>`
        : `<button class="step ${checks.has(i) ? "done" : ""}" data-i="${i}"><span class="num">${checks.has(i) ? "✓" : ++n}</span><span class="txt">${esc(s)}</span></button>`).join("")}</div>
      <p class="alldone" id="alldone" ${total && doneCount === total ? "" : "hidden"}>All done — enjoy! 🎉</p>
      ${total ? `<button class="btn ghost full" id="reset" style="margin-top:6px">Start over (uncheck all)</button>` : ""}

      ${r.notes ? `<h2 class="sec">Notes</h2><div class="notes">${linkify(r.notes)}</div>` : ""}

      <label class="toggle"><input type="checkbox" id="awake" ${awake ? "checked" : ""}> Keep screen on while cooking</label>
    </div>`;

  $("#back").addEventListener("click", () => (history.length > 1 ? history.back() : go("#/", true)));
  $("#steps").addEventListener("click", (e) => {
    const b = e.target.closest(".step"); if (!b) return;
    const i = +b.dataset.i;
    checks.has(i) ? checks.delete(i) : checks.add(i);
    saveChecks(r, checks);
    // number shown = position among real steps
    let k = 0; for (let j = 0; j <= i; j++) if (!isHeading(steps[j])) k++;
    b.classList.toggle("done", checks.has(i));
    b.querySelector(".num").textContent = checks.has(i) ? "✓" : k;
    const d = steps.filter((s, j) => !isHeading(s) && checks.has(j)).length;
    $("#pc").textContent = `${d} of ${total} done`;
    $("#pb").style.width = (d / total) * 100 + "%";
    $("#alldone").hidden = d !== total;
  });
  $("#reset")?.addEventListener("click", () => { saveChecks(r, new Set()); renderCook(r); });
  $("#awake").addEventListener("change", (e) => { store.set("keepAwake", e.target.checked); keepAwake(e.target.checked); });
  keepAwake(awake);
}

function renderIngredients(list) {
  let html = "", open = false;
  for (const s of list) {
    if (isHeading(s)) { if (open) html += "</ul>"; html += `<h3 class="sub">${esc(headingText(s))}</h3>`; open = false; }
    else { if (!open) { html += `<ul class="ing">`; open = true; } html += `<li>${esc(s)}</li>`; }
  }
  return html + (open ? "</ul>" : "");
}

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && "wakeLock" in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}

/* ----- Edit mode ----- */
function renderEdit(r) {
  state.view = "edit"; state.currentId = r?.id || null;
  const draftKey = "draft:" + (r?.id || "new");
  const base = {
    title: r?.title || "", source_url: r?.source_url || "", servings: r?.servings || "", total_time: r?.total_time || "",
    ingredients: listToLines(r?.ingredients), steps: listToLines(r?.steps), notes: r?.notes || "", image_url: r?.image_url || "",
  };

  app.innerHTML = `
    <header class="top"><button class="iconbtn" id="cancel">Cancel</button><h1 style="text-align:center">${r ? "Edit recipe" : "New recipe"}</h1><button class="iconbtn" id="save2">Save</button></header>
    <form class="wrap" id="f" autocomplete="off">
      <div class="banner" id="changedBanner" hidden>Someone else just changed this recipe. If you save, you'll be asked before anything is overwritten.</div>

      <div class="importbox">
        <b>From a website?</b> Paste the link and tap Import to fill in the recipe for you.
        <div class="row"><input name="source_url" type="url" inputmode="url" placeholder="https://…" style="flex:3"><button type="button" class="btn" id="imp" style="flex:1">Import</button></div>
        <div class="status" id="impStatus"></div>
      </div>

      <label class="field"><span>Title</span><input name="title" required maxlength="140" placeholder="e.g. Grandma's Apple Pie"></label>
      <div class="row">
        <label class="field"><span>Serves</span><input name="servings" maxlength="40" placeholder="e.g. 6"></label>
        <label class="field"><span>Time</span><input name="total_time" maxlength="40" placeholder="e.g. 1 hr 15 min"></label>
      </div>
      <label class="field"><span>Ingredients</span>
        <textarea name="ingredients" rows="8" placeholder="2 cups flour&#10;1 tsp salt&#10;3 eggs"></textarea>
        <p class="hint">One ingredient per line.</p></label>
      <label class="field"><span>Instructions</span>
        <textarea name="steps" rows="10" placeholder="Preheat oven to 350°F.&#10;Mix the dry ingredients.&#10;Add eggs and stir."></textarea>
        <p class="hint">One step per line — press Enter between steps. Each line becomes a step you can check off. Tip: start a line with # to make a heading, like <b># Sauce</b>.</p></label>
      <label class="field"><span>Notes <span style="font-weight:400;color:var(--muted)">(optional)</span></span>
        <textarea name="notes" rows="3" style="min-height:90px" placeholder="Family tips, substitutions…"></textarea></label>
      <input type="hidden" name="image_url">
      <button class="btn full" id="save">Save recipe</button>
      ${r ? `<button type="button" class="btn danger full" id="del" style="margin-top:28px">Delete recipe</button>` : ""}
    </form>`;

  const f = $("#f");
  const fill = (v) => { for (const k of Object.keys(base)) if (f[k] && v[k] != null) f[k].value = v[k]; };
  const read = () => Object.fromEntries(Object.keys(base).map((k) => [k, f[k].value]));
  const dirty = () => JSON.stringify(read()) !== JSON.stringify(base);
  fill(base);

  // Unsaved draft from before (app closed, offline, etc.)
  const draft = store.get(draftKey);
  if (draft && JSON.stringify(draft.values) !== JSON.stringify(base)) {
    ask("You have unsaved changes from before. Bring them back?", "Restore", "Discard").then((yes) => {
      if (yes) fill(draft.values); else store.del(draftKey);
    });
  }
  let t;
  f.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { if (dirty()) store.set(draftKey, { values: read() }); }, 400); });

  $("#imp").addEventListener("click", () => importFromLink(f));
  f.source_url.addEventListener("paste", () => setTimeout(() => {
    const m = f.source_url.value.match(/https?:\/\/\S+/);   // shared text often includes the title too
    if (m && m[0] !== f.source_url.value) f.source_url.value = m[0];
  }, 0));

  $("#cancel").addEventListener("click", async () => {
    if (dirty() && !(await ask("Throw away your changes?", "Discard", "Keep editing"))) return;
    store.del(draftKey);
    history.length > 1 ? history.back() : go(r ? `#/r/${r.id}` : "#/", true);
  });
  $("#save2").addEventListener("click", () => f.requestSubmit());

  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = read();
    if (!v.title.trim()) { toast("Please give the recipe a title."); f.title.focus(); return; }
    const row = {
      title: v.title.trim(),
      source_url: safeUrl(v.source_url.trim()) || null,
      servings: v.servings.trim() || null,
      total_time: v.total_time.trim() || null,
      ingredients: linesToList(v.ingredients, "ingredients"),
      steps: linesToList(v.steps, "steps"),
      notes: v.notes.trim() || null,
      image_url: safeUrl(v.image_url) || null,
    };
    store.set(draftKey, { values: v });
    const btns = [$("#save"), $("#save2")]; btns.forEach((b) => (b.disabled = true));
    try {
      let saved;
      if (r) {
        // Only save if nobody changed it since this form was opened
        let res = await sb.from("recipes").update(row).eq("id", r.id).eq("updated_at", r.updated_at).select();
        if (res.error) throw res.error;
        if (!res.data.length) {
          // Someone saved this recipe after you opened it.
          const ok = await ask("Someone else saved changes to this recipe while you were editing. Replace their version with yours?", "Use mine", "Go back");
          if (!ok) { btns.forEach((b) => (b.disabled = false)); return; }
          res = await sb.from("recipes").update(row).eq("id", r.id).select();
          if (res.error) throw res.error;
          if (!res.data.length) { toast("This recipe was deleted by someone else. Your text is saved as a draft."); btns.forEach((b) => (b.disabled = false)); return; }
        }
        saved = res.data[0];
      } else {
        const res = await sb.from("recipes").insert(row).select().single();
        if (res.error) throw res.error;
        saved = res.data;
      }
      store.del(draftKey);
      upsertLocal(saved); saveCache();
      toast("Saved — everyone can see it now");
      go(`#/r/${saved.id}`, true);
    } catch (err) {
      btns.forEach((b) => (b.disabled = false));
      toast(navigator.onLine ? "Couldn't save. Your changes are kept on this phone — try again." : "You're offline. Your changes are kept on this phone — tap Save when you're back online.", 4500);
    }
  });

  $("#del")?.addEventListener("click", async () => {
    if (!(await ask(`Delete “${r.title}” for everyone? This can't be undone.`, "Delete", "Keep it"))) return;
    const { error } = await sb.from("recipes").delete().eq("id", r.id);
    if (error) { toast("Couldn't delete. Check your connection."); return; }
    state.recipes = state.recipes.filter((x) => x.id !== r.id); saveCache();
    store.del(draftKey); store.del("checks:" + r.id);
    toast("Recipe deleted");
    go("#/", true);
  });
}

async function importFromLink(f) {
  const st = $("#impStatus"), btn = $("#imp");
  const m = f.source_url.value.match(/https?:\/\/\S+/);
  if (!m) { st.className = "status err"; st.textContent = "Paste a full web address first (starting with https://)."; return; }
  f.source_url.value = m[0];
  if (!navigator.onLine) { st.className = "status err"; st.textContent = "You're offline — connect to import."; return; }
  btn.disabled = true; btn.textContent = "…"; st.className = "status"; st.textContent = "Reading the recipe…";
  try {
    const { data, error } = await sb.functions.invoke("import-recipe", { body: { url: m[0] } });
    if (error) throw error;
    if (data?.error) {
      if (data.title && !f.title.value.trim()) f.title.value = data.title;
      st.className = "status err"; st.textContent = data.error + " The link is still saved — you can type or paste the recipe below.";
      return;
    }
    const r = data.recipe;
    if ((f.ingredients.value.trim() || f.steps.value.trim()) &&
        !(await ask("Replace what's already typed with the imported recipe?", "Replace", "Keep mine"))) { st.textContent = ""; return; }
    if (r.title) f.title.value = r.title;
    f.ingredients.value = listToLines(r.ingredients);
    f.steps.value = listToLines(r.steps);
    if (r.servings) f.servings.value = r.servings;
    if (r.total_time) f.total_time.value = r.total_time;
    f.image_url.value = r.image_url || "";
    f.dispatchEvent(new Event("input"));
    st.className = "status good";
