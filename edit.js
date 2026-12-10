// Family Recipes — add / edit a recipe, and importing from a website

/* ----- Edit mode ----- */
function renderEdit(r) {
  state.view = "edit"; state.currentId = r?.id || null;
  const draftKey = "draft:" + (r?.id || "new");
  const base = {
    title: r?.title || "", source_url: r?.source_url || "", servings: r?.servings || "", total_time: r?.total_time || "",
    ingredients: listToLines(r?.ingredients), steps: listToLines(r?.steps), notes: r?.notes || "", image_url: r?.image_url || "",
    photos: JSON.stringify(listOf(r?.photos)), card_photos: JSON.stringify(listOf(r?.card_photos)),
    categories: JSON.stringify(listOf(r?.categories)),
  };
  const added = []; // pictures uploaded while this form is open

  app.innerHTML = `
    <header class="top"><button class="iconbtn" id="cancel">Cancel</button><h1 style="text-align:center">${r ? "Edit recipe" : "New recipe"}</h1><button class="iconbtn" id="save2">Save</button></header>
    <form class="wrap" id="f" autocomplete="off">
      <div class="banner" id="changedBanner" hidden>Someone else just changed this recipe. If you save, you'll be asked before anything is overwritten.</div>

      <div class="importbox">
        <b>From a website?</b> Paste the link and tap Import to fill in the recipe for you.
        <div class="row"><input name="source_url" type="url" inputmode="url" placeholder="https://…" style="flex:3"><button type="button" class="btn" id="imp" style="flex:1">Import</button></div>
        <div class="status" id="impStatus"></div>
        ${pasteHtml()}
      </div>

      ${pickerHtml("card_photos", "📜 Original recipe card", "Have a handwritten card? Take a picture to keep the original — you can type it in below too, or not.")}

      <label class="field"><span>Title</span><input name="title" required maxlength="140" placeholder="e.g. Grandma's Apple Pie"></label>
      <div class="row">
        <label class="field"><span>Serves</span><input name="servings" maxlength="40" placeholder="e.g. 6"></label>
        <label class="field"><span>Time</span><input name="total_time" maxlength="40" placeholder="e.g. 1 hr 15 min"></label>
      </div>
      <div class="field">
        <span class="lbl">Categories <span style="font-weight:400;color:var(--muted)">(tap all that fit)</span></span>
        <div class="filters wrapchips" id="catPick">${CATEGORIES.map(([c, i]) => `<button type="button" data-c="${c}">${i} ${c}</button>`).join("")}</div>
        <input type="hidden" name="categories">
      </div>
      <label class="field"><span>Ingredients</span>
        <textarea name="ingredients" rows="8" placeholder="2 cups flour&#10;1 tsp salt&#10;3 eggs"></textarea>
        <p class="hint">One ingredient per line.</p></label>
      <label class="field"><span>Instructions</span>
        <textarea name="steps" rows="10" placeholder="Preheat oven to 350°F.&#10;Mix the dry ingredients.&#10;Add eggs and stir."></textarea>
        <p class="hint">One step per line — press Enter between steps. Each line becomes a step you can check off. Tip: start a line with # to make a heading, like <b># Sauce</b>.</p></label>
      <label class="field"><span>Notes <span style="font-weight:400;color:var(--muted)">(optional)</span></span>
        <textarea name="notes" rows="3" style="min-height:90px" placeholder="Family tips, substitutions…"></textarea></label>
      ${pickerHtml("photos", "📷 Photos of the finished dish", "Show everyone how it turned out.")}
      <input type="hidden" name="image_url">
      <button class="btn full" id="save">Save recipe</button>
      ${r ? `<button type="button" class="btn danger full" id="del" style="margin-top:28px">Delete recipe</button>` : ""}
    </form>`;

  const f = $("#f");
  const fill = (v) => { for (const k of Object.keys(base)) if (f[k] && v[k] != null) f[k].value = v[k]; };
  const read = () => Object.fromEntries(Object.keys(base).map((k) => [k, f[k].value]));
  const dirty = () => JSON.stringify(read()) !== JSON.stringify(base);
  fill(base);
  const drawCats = () => { const on = listOf(f.categories.value); $("#catPick").querySelectorAll("button").forEach((b) => b.classList.toggle("on", on.includes(b.dataset.c))); };
  $("#catPick").addEventListener("click", (e) => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    const on = listOf(f.categories.value), c = b.dataset.c;
    f.categories.value = JSON.stringify(on.includes(c) ? on.filter((x) => x !== c) : CATEGORIES.map(([n]) => n).filter((n) => n === c || on.includes(n)));
    drawCats(); f.dispatchEvent(new Event("input"));
  });
  drawCats();
  const redraw = [photoPicker(f, "card_photos", "card", added), photoPicker(f, "photos", "dish", added), drawCats];

  // Unsaved draft from before (app closed, offline, etc.)
  const draft = store.get(draftKey);
  if (draft && JSON.stringify(draft.values) !== JSON.stringify(base)) {
    ask("You have unsaved changes from before. Bring them back?", "Restore", "Discard").then((yes) => {
      if (yes) { fill(draft.values); redraw.forEach((d) => d()); } else store.del(draftKey);
    });
  }
  let t;
  f.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { if (dirty()) store.set(draftKey, { values: read() }); }, 400); });

  $("#imp").addEventListener("click", () => importFromLink(f));
  setupPaste(f);
  f.source_url.addEventListener("paste", () => setTimeout(() => {
    const m = f.source_url.value.match(/https?:\/\/\S+/);   // shared text often includes the title too
    if (m && m[0] !== f.source_url.value) f.source_url.value = m[0];
  }, 0));

  $("#cancel").addEventListener("click", async () => {
    if (dirty() && !(await ask("Throw away your changes?", "Discard", "Keep editing"))) return;
    store.del(draftKey);
    removePhotos(added); // pictures added but never saved
    history.length > 1 ? history.back() : go(r ? `#/r/${r.id}` : "#/", true);
  });
  $("#save2").addEventListener("click", () => f.requestSubmit());

  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = read();
    if (!v.title.trim()) { toast("Please give the recipe a title."); f.title.focus(); return; }
    const row = {
      title: v.title.trim(),
      source_url: safeUrl(v.source_url.trim()) || null,
      servings: v.servings.trim() || null,
      total_time: v.total_time.trim() || null,
      ingredients: linesToList(v.ingredients, "ingredients"),
      steps: linesToList(v.steps, "steps"),
      notes: v.notes.trim() || null,
      image_url: safeUrl(v.image_url) || null,
      photos: listOf(v.photos),
      card_photos: listOf(v.card_photos),
      categories: listOf(v.categories),
    };
    store.set(draftKey, { values: v });
    const btns = [$("#save"), $("#save2")]; btns.forEach((b) => (b.disabled = true));
    try {
      let saved;
      if (r) {
        // Only save if nobody changed it since this form was opened
        let res = await sb.from("recipes").update(row).eq("id", r.id).eq("updated_at", r.updated_at).select();
        if (res.error) throw res.error;
        if (!res.data.length) {
          // Someone saved this recipe after you opened it.
          const ok = await ask("Someone else saved changes to this recipe while you were editing. Replace their version with yours?", "Use mine", "Go back");
          if (!ok) { btns.forEach((b) => (b.disabled = false)); return; }
          res = await sb.from("recipes").update(row).eq("id", r.id).select();
          if (res.error) throw res.error;
          if (!res.data.length) { toast("This recipe was deleted by someone else. Your text is saved as a draft."); btns.forEach((b) => (b.disabled = false)); return; }
        }
        saved = res.data[0];
      } else {
        const res = await sb.from("recipes").insert(row).select().single();
        if (res.error) throw res.error;
        saved = res.data;
      }
      store.del(draftKey);
      const kept = new Set([...row.photos, ...row.card_photos]);
      removePhotos([...listOf(base.photos), ...listOf(base.card_photos), ...added].filter((p) => !kept.has(p)));
      upsertLocal(saved); saveCache();
      toast("Saved — everyone can see it now");
      go(`#/r/${saved.id}`, true);
    } catch (err) {
      btns.forEach((b) => (b.disabled = false));
      toast(navigator.onLine ? "Couldn't save. Your changes are kept on this phone — try again." : "You're offline. Your changes are kept on this phone — tap Save when you're back online.", 4500);
    }
  });

  $("#del")?.addEventListener("click", async () => {
    if (!(await ask(`Delete “${r.title}” for everyone? This can't be undone.`, "Delete", "Keep it"))) return;
    const { error } = await sb.from("recipes").delete().eq("id", r.id);
    if (error) { toast("Couldn't delete. Check your connection."); return; }
    state.recipes = state.recipes.filter((x) => x.id !== r.id); saveCache();
    removePhotos([...listOf(r.photos), ...listOf(r.card_photos), ...added]);
    store.del(draftKey); store.del("checks:" + r.id);
    toast("Recipe deleted");
    go("#/", true);
  });
}
