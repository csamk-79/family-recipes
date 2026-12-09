// Family Recipes — family favorites and "I made it!"

/* ----- Favorites and "Made it" ----- */
const fmtDay = (d) => new Date(d + "T12:00").toLocaleDateString(undefined,
  { month: "short", day: "numeric", year: d.slice(0, 4) === String(new Date().getFullYear()) ? undefined : "numeric" });

function updateSocial(r) {
  const box = $("#social"); if (!box) return;
  const me = myId(), favs = favsFor(r.id), cooks = cooksFor(r.id);
  const mineFav = favs.some((f) => f.user_id === me);
  const mineToday = cooks.find((c) => c.user_id === me && c.made_on === todayStr());
  $("#fav").innerHTML = `${mineFav ? "❤️" : "🤍"} Favorite${favs.length ? ` · ${favs.length}` : ""}`;
  $("#fav").classList.toggle("on", mineFav);
  document.querySelectorAll(".madeBtn").forEach((b) => { b.textContent = mineToday ? "✅ Made it!" : "🍳 I made it!"; b.classList.toggle("on", !!mineToday); });

  const byUser = {};
  cooks.forEach((c) => {
    const u = byUser[c.user_id] || (byUser[c.user_id] = { n: 0, last: "" });
    u.n++; if (c.made_on > u.last) u.last = c.made_on;
  });
  const made = Object.entries(byUser).sort((a, b) => b[1].last.localeCompare(a[1].last))
    .map(([u, v]) => `<b>${esc(nameOf(u))}</b>${v.n > 1 ? ` ${v.n}×` : ""} <span class="muted">(${v.n > 1 ? "last " : ""}${fmtDay(v.last)})</span>`).join(" · ");
  box.innerHTML = `
    ${favs.length ? `<p>❤️ Family favorite of ${favs.map((f) => esc(nameOf(f.user_id))).join(", ")}</p>` : ""}
    ${made ? `<p>✅ Made by ${made}</p>` : `<p class="muted no-print">Nobody has marked this as made yet.</p>`}
    ${mineToday ? `<p class="muted no-print">You marked it made today. <button class="linkbtn" id="undoMade">Undo</button></p>` : ""}`;
  $("#undoMade")?.addEventListener("click", () => undoMade(r, mineToday.id));
}

async function toggleFav(r) {
  if (!navigator.onLine) return toast("You're offline — connect to change favorites.");
  const me = myId(), mine = favsFor(r.id).some((f) => f.user_id === me);
  if (mine) state.favs = state.favs.filter((f) => !(f.recipe_id === r.id && f.user_id === me));
  else state.favs.push({ recipe_id: r.id, user_id: me });
  updateSocial(r);
  const res = mine ? await sb.from("favorites").delete().eq("recipe_id", r.id).eq("user_id", me)
    : await sb.from("favorites").insert({ recipe_id: r.id, user_id: me });
  if (res.error && !/duplicate/i.test(res.error.message)) { toast("Couldn't save that. Try again."); await refresh(); }
  saveCache();
}

async function markMade(r) {
  if (cooksFor(r.id).some((c) => c.user_id === myId() && c.made_on === todayStr())) return toast("Already marked as made today 👍");
  if (!navigator.onLine) return toast("You're offline — connect to mark it as made.");
  const { data, error } = await sb.from("cooks").insert({ recipe_id: r.id, user_id: myId(), made_on: todayStr() })
    .select("id, recipe_id, user_id, made_on").single();
  if (error) return toast("Couldn't save that. Try again.");
  if (!state.cooks.some((c) => c.id === data.id)) state.cooks.push(data);
  saveCache(); updateSocial(r);
  toast("Marked as made — nice cooking! 🍳");
}

async function undoMade(r, id) {
  const { error } = await sb.from("cooks").delete().eq("id", id);
  if (error) return toast("Couldn't undo. Check your connection.");
  state.cooks = state.cooks.filter((c) => c.id !== id);
  saveCache(); updateSocial(r);
}
