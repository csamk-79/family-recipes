// Family Recipes — fill in a recipe from a website link

async function importFromLink(f) {
  const st = $("#impStatus"), btn = $("#imp");
  const m = f.source_url.value.match(/https?:\/\/\S+/);
  if (!m) { st.className = "status err"; st.textContent = "Paste a full web address first (starting with https://)."; return; }
  f.source_url.value = m[0];
  if (!navigator.onLine) { st.className = "status err"; st.textContent = "You're offline — connect to import."; return; }
  btn.disabled = true; btn.textContent = "…"; st.className = "status"; st.textContent = "Reading the recipe… (a fussy website can take up to a minute)";
  try {
    const { data, error } = await sb.functions.invoke("import-recipe", { body: { url: m[0] } });
    if (error) throw error;
    let r = data?.recipe;
    if (!r && data?.text) { // the backup reader sent the page as plain text — sort it out here
      const p = parseRecipeText(data.text);
      if (p.ingredients.length && p.steps.length) r = p;
    }
    if (!r) {
      if (data?.title && !f.title.value.trim()) f.title.value = data.title;
      st.className = "status err";
      st.textContent = (data?.error || "Couldn't find a recipe on that page.") + " The link is saved — copy the recipe from the website and paste it below.";
      showPaste(true);
      return;
    }
    await fillRecipe(f, r, st, "imported");
  } catch {
    st.className = "status err"; st.textContent = "Couldn't reach the importer. Try again in a moment.";
  } finally { btn.disabled = false; btn.textContent = "Import"; }
}
