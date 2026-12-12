// Family Recipes — the recipe list, search and filters

const SEARCH_BY = [["all", "Everything"], ["name", "Recipe name"], ["ingredient", "Ingredient"], ["person", "Who added it"]];

function renderList() {
  state.view = "list"; state.currentId = null;
  syncCats();
  const used = CATEGORIES.filter(([c]) => state.recipes.some((r) => listOf(r.categories).includes(c)));
  if (state.cat && state.cat !== "fav" && !used.some(([c]) => c === state.cat)) state.cat = "";
  app.innerHTML = `
    <header class="top"><h1>🍲 Family Recipes</h1><a class="iconbtn" href="#/settings" aria-label="Settings" style="text-decoration:none">⚙️</a></header>
    <div class="wrap">
      <div class="searchrow">
        <input class="search" id="q" type="search" placeholder="Search…" value="${esc(state.search)}">
        <select id="by" aria-label="Search by">${SEARCH_BY.map(([v, l]) => `<option value="${v}" ${state.searchBy === v ? "selected" : ""}>${l}</option>`).join("")}</select>
      </div>
      <div class="filters" id="cats">
        <button data-c="" class="${!state.cat ? "on" : ""}">All</button>
        <button data-c="fav" class="${state.cat === "fav" ? "on" : ""}">❤️ Family favorites</button>
        ${used.map(([c, i]) => `<button data-c="${esc(c)}" class="${state.cat === c ? "on" : ""}">${catLabel(c, i)}</button>`).join("")}
      </div>
      <div id="items"></div>
    </div>
    <a class="btn fab" href="#/new">＋ Add recipe</a>`;
  fillList();
  $("#q").addEventListener("input", (e) => { state.search = e.target.value; fillList(); });
  $("#by").addEventListener("change", (e) => {
    state.searchBy = e.target.value;
    $("#q").placeholder = e.target.value === "all" ? "Search…" : `Search by ${SEARCH_BY.find(([v]) => v === e.target.value)[1].toLowerCase()}…`;
    fillList();
  });
  $("#cats").addEventListener("click", (e) => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    state.cat = b.dataset.c;
    $("#cats").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    fillList();
  });
}

function matches(r, q, by) {
  if (!q) return true;
  const has = (t) => String(t || "").toLowerCase().includes(q);
  const name = has(r.title), ing = (r.ingredients || []).some(has), person = has(nameOf(r.created_by));
  if (by === "name") return name;
  if (by === "ingredient") return ing;
  if (by === "person") return person;
  return name || ing || person || listOf(r.categories).some(has) || has(r.notes);
}

function fillList() {
  const box = $("#items"); if (!box) return;
  if (!state.recipes.length) { box.innerHTML = `<div class="empty">No recipes yet.<br>Tap <b>＋ Add recipe</b> to add the first one!</div>`; return; }
  const q = state.search.trim().toLowerCase();
  let list = state.recipes.filter((r) => matches(r, q, state.searchBy));
  if (state.cat === "fav") {
    list = list.filter((r) => favsFor(r.id).length).sort((a, b) => favsFor(b.id).length - favsFor(a.id).length);
  } else if (state.cat) list = list.filter((r) => listOf(r.categories).includes(state.cat));
  if (!list.length) {
    box.innerHTML = `<div class="empty">${state.cat === "fav" && !q ? "No favorites yet.<br>Open a recipe and tap 🤍 Favorite to add one." : "No recipes match."}</div>`;
    return;
  }
  box.innerHTML = list.map((r) => {
    const hearts = favsFor(r.id).length, made = cooksFor(r.id).length, mine = favsFor(r.id).some((f) => f.user_id === myId());
    const cats = listOf(r.categories);
    return `<a class="card" href="#/r/${r.id}">
      <div class="t">${esc(r.title)}</div>
      <div class="m">Added by ${esc(nameOf(r.created_by))}${r.source_url ? " · 🔗 website" : ""}${r.total_time ? " · ⏱ " + esc(r.total_time) : ""}</div>
      ${cats.length || hearts || made ? `<div class="badges">
        ${cats.map((c) => `<span>${catIcon(c)} ${esc(c)}</span>`).join("")}
        ${hearts ? `<span class="heart">❤️ ${hearts}${mine ? " (you)" : ""}</span>` : ""}
        ${made ? `<span>✅ Made ${made}×</span>` : ""}
      </div>` : ""}
    </a>`;
  }).join("");
}
