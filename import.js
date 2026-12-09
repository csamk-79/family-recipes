// Family Recipes — fill in a recipe from a website link

async function importFromLink(f) {
  const st = $("#impStatus"), btn = $("#imp");
  const m = f.source_url.value.match(/https?:\/\/\S+/);
  if (!m) { st.className = "status err"; st.textContent = "Paste a full web address first (starting with https://)."; return; }
  f.source_url.value = m[0];
  if (!navigator.onLine) { st.className = "status err"; st.textContent = "You're offline — connect to import."; return; }
  btn.disabled = true; btn.textContent = "…"; st.className = "status"; st.textContent = "Reading the recipe…";
  try {
    const { data, error } = await sb.functions.invoke("import-recipe", { body: { url: m[0] } });
    if (error) throw error;
    if (data?.error) {
      if (data.title && !f.title.value.trim()) f.title.value = data.title;
      st.className = "status err"; st.textContent = data.error + " The link is still saved — you can type or paste the recipe below.";
      return;
    }
    const r = data.recipe;
    if ((f.ingredients.value.trim() || f.steps.value.trim()) &&
        !(await ask("Replace what's already typed with the imported recipe?", "Replace", "Keep mine"))) { st.textContent = ""; return; }
    if (r.title) f.title.value = r.title;
    f.ingredients.value = listToLines(r.ingredients);
    f.steps.value = listToLines(r.steps);
    if (r.servings) f.servings.value = r.servings;
    if (r.total_time) f.total_time.value = r.total_time;
    f.image_url.value = r.image_url || "";
    f.dispatchEvent(new Event("input"));
    st.className = "status good";
    st.textContent = `Imported ${r.ingredients.length} ingredients and ${r.steps.filter((s) => !isHeading(s)).length} steps. Check it over, then Save.`;
  } catch {
    st.className = "status err"; st.textContent = "Couldn't reach the importer. Try again in a moment.";
  } finally { btn.disabled = false; btn.textContent = "Import"; }
}
