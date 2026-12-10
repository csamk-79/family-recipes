// Family Recipes — starts the app (loads last)

/* ---------------- start up ---------------- */
// A recipe link shared to the app from another app (Android "Share" → Recipes)
(function readShared() {
  const q = new URLSearchParams(location.search);
  if (!["shared_url", "shared_text", "shared_title"].some((k) => q.has(k))) return;
  const m = [q.get("shared_url"), q.get("shared_text"), q.get("shared_title")].join(" ").match(/https?:\/\/\S+/);
  if (m) state.sharedUrl = m[0];
  history.replaceState(null, "", location.pathname);
})();
function openShared() {
  const u = state.sharedUrl; if (!u || !state.me) return;
  state.sharedUrl = null;
  go("#/new", true);
  const f = $("#f"); if (!f) return;
  f.source_url.value = u;
  importFromLink(f);
}

async function boot() {
  const hadCache = loadCache();
  if (hadCache && state.me) route();
  try { await loadAll(); }
  catch {
    if (!hadCache) { app.innerHTML = `<div class="wrap center"><p class="empty">Couldn't connect. Check your internet and try again.</p><button class="btn" onclick="location.reload()">Try again</button></div>`; return; }
  }
  subscribe();
  if (state.view !== "edit") route();
  openShared();
}

function setOnline() { document.body.classList.toggle("is-offline", !navigator.onLine); }
addEventListener("online", () => { setOnline(); refresh(); });
addEventListener("offline", setOnline);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (state.view === "cook" && store.get("keepAwake", true)) keepAwake(true);
  refresh(); // catch anything missed while the phone was asleep
});
setOnline();

if (SUPABASE_URL.startsWith("PASTE")) {
  app.innerHTML = `<div class="wrap center"><div class="logo">🔧</div><p style="text-align:center">Almost there! Paste your Supabase project URL and publishable key at the top of the script in <b>index.html</b>.</p></div>`;
} else (async () => {
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: "implicit" } });
  sb.auth.onAuthStateChange((event, session) => {
    state.session = session;
    if (event === "PASSWORD_RECOVERY") { state.recovery = true; renderNewPassword(); return; }
    if (event === "SIGNED_OUT") {
      state.me = null; state.recipes = []; state.names = {};
      if (state.channel) { sb.removeChannel(state.channel); state.channel = null; }
      store.del("cache");
      go("#/", true);
    }
  });
  const { data } = await sb.auth.getSession();
  state.session = data.session;
  if (state.session) boot(); else route();
})();
