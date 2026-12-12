// Family Recipes — the family's shared category list (kept in Supabase), and "＋ New"

const startsWithEmoji = (s) => /^\p{Extended_Pictographic}/u.test(s);
// "🍝 Pasta" → ["🍝", "Pasta"]
function splitEmoji(s) {
  const m = s.match(/^((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:\uFE0F|\u200D|\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier})*)\s*(.*)$/u);
  return m && m[2] ? [m[1], m[2]] : ["", s];
}
const tidyName = (s) => s.replace(/\s+/g, " ").trim().slice(0, 40);
function addCat(c) {
  if (c && !CATEGORIES.some(([n]) => n === c)) CATEGORIES.push([c, startsWithEmoji(c) ? "" : "🏷"]);
}
function useList(rows) {
  CATEGORIES.splice(0, CATEGORIES.length, ...rows.map((c) => [c.name, startsWithEmoji(c.name) ? "" : c.icon]));
}
try { const saved = store.get("catList"); if (saved?.length) useList(saved); } catch {}

let catsLoaded = false, catsLoading = false, catsChan = null, catDraw = null;
async function loadCats() {
  if (!sb || !state.session || catsLoading) return;
  catsLoading = true;
  try {
    const { data, error } = await sb.from("categories").select("name,icon,sort").order("sort").order("name");
    if (error || !data) return;
    useList(data); store.set("catList", data); catsLoaded = true;
    state.recipes.forEach((r) => listOf(r.categories).forEach(addCat));
    if (!catsChan) catsChan = sb.channel("cats").on("postgres_changes", { event: "*", schema: "public", table: "categories" }, () => loadCats()).subscribe();
    // Show the new list on the screen that's open
    if (state.view === "list") renderList();
    if (state.view === "settings" && !$("#catList input")) drawCatManager();
    if (state.view === "edit" && catDraw && $("#catPick") && !$("#newCatBox")) { $("#catPick").innerHTML = catChips(); catDraw(); }
  } catch {} finally { catsLoading = false; }
}
// Adds any category the family has used on a recipe (and loads the shared list the first time)
function syncCats() {
  if (!catsLoaded) loadCats();
  state.recipes.forEach((r) => listOf(r.categories).forEach(addCat));
}
const catLabel = (c, i) => esc(`${i || ""} ${c}`.trim());
const catChips = () =>
  CATEGORIES.map(([c, i]) => `<button type="button" data-c="${esc(c)}">${catLabel(c, i)}</button>`).join("") +
  `<button type="button" id="newCat">＋ New</button>`;

// Saves a new category for everyone. Returns its name (or the existing one with the same name).
async function createCat(raw) {
  let [icon, name] = splitEmoji(tidyName(raw));
  name = tidyName(name);
  if (!name) return "";
  const same = CATEGORIES.find(([n]) => n.toLowerCase() === name.toLowerCase());
  if (same) return same[0];
  CATEGORIES.push([name, icon || "🏷"]);
  try { await sb.from("categories").upsert({ name, icon: icon || "🏷" }, { onConflict: "name", ignoreDuplicates: true }); } catch {}
  return name;
}

function setupNewCat(f, drawCats) {
  const pick = $("#catPick");
  catDraw = drawCats;
  const redraw = () => { pick.innerHTML = catChips(); drawCats(); };
  // A restored draft may have a category that isn't on the list yet
  f.addEventListener("input", () => {
    const missing = listOf(f.categories.value).filter((c) => !CATEGORIES.some(([n]) => n === c));
    if (missing.length) { missing.forEach(addCat); redraw(); }
  });
  pick.addEventListener("click", async (e) => {
    if (e.target.closest("#newCat")) {
      $("#newCat").outerHTML = `<span id="newCatBox" style="display:flex;gap:6px;flex-wrap:wrap;width:100%">
        <input id="newCatName" maxlength="40" placeholder="e.g. 🍝 Pasta" enterkeyhint="done" style="flex:1;min-width:150px;padding:8px 10px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit">
        <button type="button" id="newCatAdd" class="on">Add</button><button type="button" id="newCatX">Cancel</button></span>`;
      $("#newCatName").focus();
      $("#newCatName").addEventListener("keydown", (k) => {
        if (k.key === "Enter") { k.preventDefault(); $("#newCatAdd").click(); }
        if (k.key === "Escape") redraw();
      });
    }
    if (e.target.closest("#newCatX")) redraw();
    if (e.target.closest("#newCatAdd")) {
      const name = await createCat($("#newCatName").value);
      if (!name) { $("#newCatName").focus(); return; }
      const on = listOf(f.categories.value);
      if (!on.includes(name)) f.categories.value = JSON.stringify(CATEGORIES.map(([n]) => n).filter((n) => n === name || on.includes(n)));
      redraw();
      f.dispatchEvent(new Event("input"));
      toast(`Added “${name}”`);
    }
  });
}
