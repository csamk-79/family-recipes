// Family Recipes — saving and deleting a recipe (used by the edit form in edit.js)

function setupSaveDelete(f, r, { base, added, draftKey, read }) {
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
