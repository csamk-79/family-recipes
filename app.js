// Family Recipes — core: helpers, data, live updates, switching pages (loads first)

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

/* ---------------- categories ---------------- */
const CATEGORIES = [["Breakfast", "🍳"], ["Lunch", "🥪"], ["Dinner", "🍽"], ["Appetizers", "🧀"], ["Soups", "🍲"], ["Salads", "🥗"],
  ["Meat", "🥩"], ["Veggies", "🥦"], ["Sides", "🥔"], ["Breads", "🍞"], ["Desserts", "🍰"], ["Drinks", "🥤"], ["Snacks", "🍿"], ["Holidays", "🎄"]];
const catIcon = (c) => (CATEGORIES.find(([n]) => n === c) || [, "🏷"])[1];

/* ---------------- state ---------------- */
const state = { session: null, me: null, names: {}, recipes: [], cooks: [], favs: [], view: null, currentId: null,
  search: "", searchBy: "all", cat: "", channel: null };
const favsFor = (rid) => state.favs.filter((f) => f.recipe_id === rid);
const cooksFor = (rid) => state.cooks.filter((c) => c.recipe_id === rid);
const myId = () => state.session?.user?.id;
function todayStr() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
let sb = null;

function sortRecipes() { state.recipes.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" })); }
function findRecipe(id) { return state.recipes.find((r) => r.id === id); }
function upsertLocal(row) {
  const i = state.recipes.findIndex((r) => r.id === row.id);
  if (i >= 0) state.recipes[i] = row; else state.recipes.push(row);
  sortRecipes();
}
function saveCache() { store.set("cache", { uid: myId(), me: state.me, names: state.names, recipes: state.recipes, cooks: state.cooks, favs: state.favs }); }
function loadCache() {
  const c = store.get("cache");
  if (c && c.uid === myId()) {
    state.me = c.me; state.names = c.names || {}; state.recipes = c.recipes || []; state.cooks = c.cooks || []; state.favs = c.favs || [];
    return true;
  }
  return false;
}
const nameOf = (uid) => state.names[uid] || "Someone";

/* ---------------- data ---------------- */
async function loadAll() {
  const [p, r, c, f] = await Promise.all([
    sb.from("profiles").select("id, display_name"),
    sb.from("recipes").select("*"),
    sb.from("cooks").select("id, recipe_id, user_id, made_on"),
    sb.from("favorites").select("recipe_id, user_id"),
  ]);
  for (const x of [p, r, c, f]) if (x.error) throw x.error;
  state.cooks = c.data; state.favs = f.data;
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
    .on("postgres_changes", { event: "*", schema: "public", table: "cooks" }, (payload) => {
      if (payload.eventType === "DELETE") state.cooks = state.cooks.filter((x) => x.id !== payload.old.id);
      else if (!state.cooks.some((x) => x.id === payload.new.id)) state.cooks.push(payload.new);
      saveCache();
      dataChanged(payload.new?.recipe_id || state.currentId, "SOCIAL");
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "favorites" }, (payload) => {
      const row = payload.eventType === "DELETE" ? payload.old : payload.new;
      const same = (x) => x.recipe_id === row.recipe_id && x.user_id === row.user_id;
      if (payload.eventType === "DELETE") state.favs = state.favs.filter((x) => !same(x));
      else if (!state.favs.some(same)) state.favs.push(row);
      saveCache();
      dataChanged(row.recipe_id, "SOCIAL");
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
  } else if (state.view === "edit" && id && id === state.currentId && kind !== "INSERT" && kind !== "SOCIAL") {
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
  if (state.recovery) return renderNewPassword();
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
