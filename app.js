// Family Recipes — part 1 of 2 (app2.js is part 2)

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
    x.fillStyle = "#3f7d4e"; x.fillRect(0, 0, 180, 180);
    x.font = '112px "Apple Color Emoji","Noto Color Emoji","Segoe UI Emoji",sans-serif';
    x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("🍲", 90, 100);
    const l = document.createElement("link"); l.rel = "apple-touch-icon"; l.href = c.toDataURL("image/png");
    document.head.append(l);
  } catch {}
})();

// Appearance: "system" follows the phone's setting; "light" or "dark" always uses that one
function setTheme(t) {
  store.set("theme", t);
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  updateBarColor();
}
function updateBarColor() {
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  const m = document.querySelector('meta[name="theme-color"]');
  if (m && bg) m.content = bg;
}
updateBarColor();
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", updateBarColor);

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
    : parts[0] === "settings" ? "settings"
    : parts[0] === "new" ? "edit"
    : parts[0] === "r" && parts[2] === "edit" ? "edit"
    : parts[0] === "r" ? "cook" : "list";
  if (next !== "cook") keepAwake(false);
  scrollTo(0, 0);
  if (next === "login") return renderLogin();
  if (next === "name") return renderName();
  if (next === "list") return renderList();
  if (next === "settings") return renderSettings();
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
    <header class="top"><h1>🍲 Family Recipes</h1><button class="iconbtn" id="reload" aria-label="Refresh">↻</button><a class="iconbtn" href="#/settings" aria-label="Settings" style="text-decoration:none">⚙️</a></header>
    <div class="wrap">
      <input class="search" id="q" type="search" placeholder="Search recipes or ingredients" value="${esc(state.search)}">
      <div id="items"></div>
    </div>
    <a class="btn fab" href="#/new">＋ Add recipe</a>`;
  fillList();
  $("#q").addEventListener("input", (e) => { state.search = e.target.value; fillList(); });
  $("#reload").addEventListener("click", async () => { await refresh(); toast(navigator.onLine ? "Up to date" : "You're offline"); });
}

/* ----- Settings ----- */
function renderSettings() {
  state.view = "settings"; state.currentId = null;
  const email = state.session?.user?.email || "";
  const themes = [["system", "📱 Phone"], ["light", "☀️ Light"], ["dark", "🌙 Dark"]];
  app.innerHTML = `
    <header class="top"><button class="iconbtn" id="back">‹ Back</button><h1 style="text-align:center">Settings</h1><span style="width:60px"></span></header>
    <div class="wrap">
      <section class="card set">
        <h2 class="sec">Appearance</h2>
        <div class="seg" id="theme">${themes.map(([t, label]) => `<button type="button" data-t="${t}" class="${store.get("theme", "system") === t ? "on" : ""}">${label}</button>`).join("")}</div>
        <p class="hint">“Phone” follows your phone's light or dark setting. This only changes the app on this phone.</p>
      </section>

      <section class="card set">
        <h2 class="sec">Your name</h2>
        <form id="nameF">
          <label class="field"><span>The name the family sees on recipes you add</span><input name="n" value="${esc(state.me?.display_name || "")}" maxlength="30" required></label>
          <button class="btn full">Save name</button>
          <p class="status" id="nameMsg"></p>
        </form>
      </section>

      <section class="card set">
        <h2 class="sec">Change password</h2>
        <form id="pwF">
          <input type="email" name="username" autocomplete="username" value="${esc(email)}" hidden>
          <label class="field"><span>Current password</span><input name="cur" type="password" autocomplete="current-password" required></label>
          <label class="field"><span>New password</span><input name="pw" type="password" autocomplete="new-password" required></label>
          <label class="field"><span>New password again</span><input name="pw2" type="password" autocomplete="new-password" required></label>
          <label class="toggle" style="margin:0 0 14px"><input type="checkbox" id="showPw"> Show passwords</label>
          <button class="btn full">Change password</button>
          <p class="status" id="pwMsg"></p>
        </form>
      </section>

      <section class="card set">
        <p class="meta">Signed in as <b>${esc(state.me?.display_name)}</b>${email ? ` (${esc(email)})` : ""}</p>
        <button type="button" class="btn danger full" id="out">Sign out</button>
      </section>
    </div>`;

  $("#back").addEventListener("click", () => (history.length > 1 ? history.back() : go("#/", true)));
  $("#theme").addEventListener("click", (e) => {
    const b = e.target.closest("[data-t]"); if (!b) return;
    setTheme(b.dataset.t);
    $("#theme").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
  });

  $("#nameF").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("#nameMsg"), n = e.target.n.value.trim(); if (!n) return;
    const { data, error } = await sb.from("profiles").upsert({ id: state.session.user.id, display_name: n }).select().single();
    if (error) { msg.className = "status err"; msg.textContent = "Couldn't save your name. Check your connection and try again."; return; }
    state.me = data; state.names[data.id] = data.display_name; saveCache();
    msg.className = "status good"; msg.textContent = "Saved!";
  });

  $("#showPw").addEventListener("change", (e) => {
    $("#pwF").querySelectorAll("input[name=cur], input[name=pw], input[name=pw2]").forEach((i) => (i.type = e.target.checked ? "text" : "password"));
  });
  $("#pwF").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, msg = $("#pwMsg"), btn = f.querySelector("button");
    const bad = (t) => { msg.className = "status err"; msg.textContent = t; };
    const cur = f.cur.value, pw = f.pw.value, pw2 = f.pw2.value;
    if (pw.length < 6) return bad("The new password needs at least 6 characters.");
    if (pw !== pw2) return bad("The two new passwords don't match.");
    if (pw === cur) return bad("The new password needs to be different from the current one.");
    if (!navigator.onLine) return bad("You're offline. Connect to change your password.");
    btn.disabled = true; msg.className = "status"; msg.textContent = "Changing…";
    try {
      // Make sure it's really you before changing it
      const check = await sb.auth.signInWithPassword({ email, password: cur });
      if (check.error) return bad("Your current password isn't right.");
      const { error } = await sb.auth.updateUser({ password: pw });
      if (error) return bad(/different/i.test(error.message) ? "The new password needs to be different from the current one."
        : /weak|short|characters/i.test(error.message) ? "That password is too weak. Try a longer one." : "Couldn't change your password. Try again.");
      f.reset();
      msg.className = "status good"; msg.textContent = "Password changed! Use the new one next time you sign in.";
    } catch { bad("Couldn't change your password. Check your connection and try again."); }
    finally { btn.disabled = false; }
  });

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
