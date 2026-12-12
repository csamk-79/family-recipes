// Family Recipes — Settings: rename, re-icon, delete and add categories (for everyone)

const catManagerHtml = () => `
  <section class="card set">
    <h2 class="sec">Categories</h2>
    <p class="hint" style="margin-top:0">Tap ✏️ to rename or change the icon, 🗑 to delete. Changes update every recipe for everyone. Deleting a category never deletes recipes.</p>
    <style>
      .catrow { display:flex; align-items:center; gap:8px; padding:8px 0; border-bottom:1px solid var(--line); }
      .catrow .cn { flex:1; min-width:0; } .catrow small { color:var(--muted); white-space:nowrap; }
      .catrow button { border:0; background:var(--soft); border-radius:10px; min-width:40px; height:38px; font:inherit; cursor:pointer; color:var(--ink); }
      .catrow input { padding:8px; border-radius:10px; border:1px solid var(--line); background:var(--card); color:var(--ink); font:inherit; min-width:0; }
    </style>
    <div id="catList"></div>
    <button type="button" class="btn ghost full" id="catNew" style="margin-top:12px">＋ New category</button>
  </section>`;

const catCount = (c) => state.recipes.filter((r) => listOf(r.categories).includes(c)).length;
const editRow = (c, i, key) => `
  <div class="catrow" data-n="${esc(key)}">
    <input class="ci" value="${esc(i)}" maxlength="8" placeholder="🏷" style="width:3.4em;text-align:center" aria-label="Icon">
    <input class="cn" value="${esc(c)}" maxlength="40" placeholder="Category name" aria-label="Name">
    <button type="button" data-act="save" style="background:var(--accent);color:var(--accent-ink)">Save</button>
    <button type="button" data-act="cancel" aria-label="Cancel">✕</button>
  </div>`;

function drawCatManager() {
  const box = $("#catList"); if (!box) return;
  box.innerHTML = CATEGORIES.map(([c, i]) => {
    const n = catCount(c);
    return `<div class="catrow" data-n="${esc(c)}"><span class="cn">${catLabel(c, i)}</span>
      <small>${n ? `${n} recipe${n > 1 ? "s" : ""}` : ""}</small>
      <button type="button" data-act="edit" aria-label="Edit">✏️</button><button type="button" data-act="del" aria-label="Delete">🗑</button></div>`;
  }).join("");
}

// Keep this phone's copy of the recipes in step with a rename/delete
function mirrorCat(oldName, newName) {
  state.recipes.forEach((r) => {
    const list = listOf(r.categories);
    if (list.includes(oldName)) r.categories = [...new Set(list.map((c) => (c === oldName ? newName : c)).filter(Boolean))];
  });
  saveCache();
}

function setupCatManager() {
  syncCats(); drawCatManager();
  const box = $("#catList");
  const offline = () => !navigator.onLine && (toast("You're offline — connect to change categories."), true);
  $("#catNew").addEventListener("click", () => {
    if ($("#catList .catrow input")) return;
    box.insertAdjacentHTML("afterbegin", editRow("", "", ""));
    box.querySelector(".ci").focus();
  });
  box.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const row = b.closest(".catrow"), old = row.dataset.n, act = b.dataset.act;
    if (act === "cancel") return drawCatManager();
    if (act === "edit") {
      if ($("#catList .catrow input")) drawCatManager();
      const r2 = [...box.querySelectorAll(".catrow")].find((x) => x.dataset.n === old); if (!r2) return;
      const [c, i] = CATEGORIES.find(([n]) => n === old) || [old, ""];
      const [ei, en] = i ? [i, c] : splitEmoji(c);
      r2.outerHTML = editRow(en, ei, old); box.querySelector("input.cn").focus();
      return;
    }
    if (offline()) return;
    if (act === "del") {
      const n = catCount(old);
      if (!(await ask(`Delete the “${old}” category?${n ? ` It will be taken off ${n} recipe${n > 1 ? "s" : ""} — the recipes stay.` : ""}`, "Delete", "Keep it"))) return;
      const { error } = await sb.rpc("delete_category", { cat: old });
      if (error) return toast("Couldn't delete it. Try again.");
      mirrorCat(old, ""); toast(`Deleted “${old}”`); catsLoaded = false; await loadCats(); drawCatManager();
      return;
    }
    if (act === "save") {
      const icon = tidyName(row.querySelector(".ci").value) || "🏷";
      const name = tidyName(row.querySelector(".cn").value);
      if (!name) { row.querySelector(".cn").focus(); return toast("Type a name for the category."); }
      b.disabled = true;
      let error;
      if (!old) {
        if (CATEGORIES.some(([n]) => n.toLowerCase() === name.toLowerCase())) { b.disabled = false; return toast(`“${name}” is already on the list.`); }
        ({ error } = await sb.from("categories").insert({ name, icon }));
      } else {
        const other = CATEGORIES.find(([n]) => n !== old && n.toLowerCase() === name.toLowerCase());
        if (other && !(await ask(`“${other[0]}” already exists. Combine “${old}” into it?`, "Combine", "Cancel"))) { b.disabled = false; return; }
        ({ error } = await sb.rpc("rename_category", { old_name: old, new_name: other ? other[0] : name, new_icon: icon }));
        if (!error) mirrorCat(old, other ? other[0] : name);
      }
      if (error) { b.disabled = false; return toast("Couldn't save. Try again."); }
      toast("Saved — everyone will see the change");
      catsLoaded = false; await loadCats(); drawCatManager();
    }
  });
}
