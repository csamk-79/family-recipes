// Family Recipes — Settings: your name and changing your password

function setupAccount(email) {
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
}
