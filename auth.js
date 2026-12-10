// Family Recipes — forgot password, and choosing a new one from the email link

async function forgotPassword(email, say) {
  if (!email) return say("Type your email above first, then tap “Forgot your password?”.");
  if (!navigator.onLine) return say("You're offline. Connect first.");
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error && /rate|seconds/i.test(error.message)) return say("Please wait a minute before asking for another email.");
  say("If that email has a family account, a reset link is on its way. Check your inbox (and spam folder).", true);
}

function renderNewPassword() {
  state.view = "recovery";
  const email = state.session?.user?.email || "";
  app.innerHTML = `<div class="wrap center">
    <div class="logo">🔑</div><h1 style="text-align:center;margin:6px 0 8px">Choose a new password</h1>
    <p style="text-align:center;color:var(--muted);margin:0 0 24px">${esc(email)}</p>
    <form id="f">
      <input type="email" name="username" autocomplete="username" value="${esc(email)}" hidden>
      <label class="field"><span>New password</span><input name="pw" type="password" autocomplete="new-password" required></label>
      <label class="field"><span>New password again</span><input name="pw2" type="password" autocomplete="new-password" required></label>
      <label class="toggle" style="margin:0 0 14px"><input type="checkbox" id="showPw"> Show passwords</label>
      <button class="btn full">Save new password</button>
      <p class="status" id="msg"></p>
    </form></div>`;
  $("#showPw").addEventListener("change", (e) => $("#f").querySelectorAll("input[name=pw], input[name=pw2]").forEach((i) => (i.type = e.target.checked ? "text" : "password")));
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, msg = $("#msg"), bad = (t) => { msg.className = "status err"; msg.textContent = t; };
    if (f.pw.value.length < 6) return bad("The new password needs at least 6 characters.");
    if (f.pw.value !== f.pw2.value) return bad("The two passwords don't match.");
    f.querySelector("button").disabled = true;
    const { error } = await sb.auth.updateUser({ password: f.pw.value });
    f.querySelector("button").disabled = false;
    if (error) return bad(/different/i.test(error.message) ? "That's your old password — choose a different one." : "Couldn't save it. The email link may have expired — ask for a new one.");
    state.recovery = false;
    toast("Password changed! You're signed in.");
    history.replaceState(null, "", location.pathname);
    boot();
  });
}
