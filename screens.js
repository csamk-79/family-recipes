// Family Recipes — screens: sign in, recipe list, settings (loads after app.js)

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
    <header class="top"><h1>🍲 Family Recipes</h1><a class="iconbtn" href="#/settings" aria-label="Settings" style="text-decoration:none">⚙️</a></header>
    <div class="wrap">
      <input class="search" id="q" type="search" placeholder="Search recipes or ingredients" value="${esc(state.search)}">
      <div id="items"></div>
    </div>
    <a class="btn fab" href="#/new">＋ Add recipe</a>`;
  fillList();
  $("#q").addEventListener("input", (e) => { state.search = e.target.value; fillList(); });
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
        <h2 class="sec">Recipe updates</h2>
        <p class="meta">Recipes update by themselves whenever someone saves one, and each time you open the app. If something looks out of date, tap below.</p>
        <button type="button" class="btn ghost full" id="reload">↻ Check for new recipes now</button>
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

  $("#reload").addEventListener("click", async () => {
    if (!navigator.onLine) return toast("You're offline — connect to check for new recipes.");
    await refresh(); toast("All recipes are up to date");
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
