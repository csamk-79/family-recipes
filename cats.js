// Family Recipes — your own categories ("＋ New").
// A new category is saved with the recipe, so it shows up for everyone once a recipe uses it.

const startsWithEmoji = (s) => /^\p{Extended_Pictographic}/u.test(s);
function addCat(c) {
  if (c && !CATEGORIES.some(([n]) => n === c)) CATEGORIES.push([c, startsWithEmoji(c) ? "" : "🏷"]);
}
// Adds any category the family has used on a recipe
function syncCats() {
  state.recipes.forEach((r) => listOf(r.categories).forEach(addCat));
}
const catLabel = (c, i) => esc(`${i || ""} ${c}`.trim());
const catChips = () =>
  CATEGORIES.map(([c, i]) => `<button type="button" data-c="${esc(c)}">${catLabel(c, i)}</button>`).join("") +
  `<button type="button" id="newCat">＋ New</button>`;

function setupNewCat(f, drawCats) {
  const pick = $("#catPick");
  const redraw = () => { pick.innerHTML = catChips(); drawCats(); };
  // A restored draft may have a category that isn't on the list yet
  f.addEventListener("input", () => {
    const missing = listOf(f.categories.value).filter((c) => !CATEGORIES.some(([n]) => n === c));
    if (missing.length) { missing.forEach(addCat); redraw(); }
  });
  pick.addEventListener("click", (e) => {
    if (e.target.closest("#newCat")) {
      const btn = $("#newCat");
      btn.outerHTML = `<span id="newCatBox" style="display:flex;gap:6px;flex-wrap:wrap;width:100%">
        <input id="newCatName" maxlength="30" placeholder="e.g. 🍝 Pasta" enterkeyhint="done" style="flex:1;min-width:150px;padding:8px 10px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit">
        <button type="button" id="newCatAdd" class="on">Add</button><button type="button" id="newCatX">Cancel</button></span>`;
      $("#newCatName").focus();
      $("#newCatName").addEventListener("keydown", (k) => {
        if (k.key === "Enter") { k.preventDefault(); $("#newCatAdd").click(); }
        if (k.key === "Escape") redraw();
      });
    }
    if (e.target.closest("#newCatX")) redraw();
    if (e.target.closest("#newCatAdd")) {
      let name = $("#newCatName").value.replace(/\s+/g, " ").trim();
      if (!name) { $("#newCatName").focus(); return; }
      // Use the existing one if it's already there (Pasta = pasta)
      const plain = (n) => n.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, "").toLowerCase();
      const same = CATEGORIES.find(([n]) => plain(n) === plain(name));
      if (same) name = same[0]; else addCat(name);
      const on = listOf(f.categories.value);
      if (!on.includes(name)) f.categories.value = JSON.stringify(CATEGORIES.map(([n]) => n).filter((n) => n === name || on.includes(n)));
      redraw();
      f.dispatchEvent(new Event("input"));
      toast(`Added “${name}” — tap Save to keep it`);
    }
  });
}
