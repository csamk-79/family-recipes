// Family Recipes — share a recipe by text, email, etc. (uses the phone's own Share menu)

function recipeText(r) {
  const out = [r.title];
  const info = [r.servings && `Serves: ${r.servings}`, r.total_time && `Time: ${r.total_time}`].filter(Boolean).join(" · ");
  if (info) out.push(info);
  const list = (items, numbered) => {
    let n = 0;
    return items.map((s) => (isHeading(s) ? `\n— ${headingText(s)} —` : numbered ? `${++n}. ${s}` : `• ${s}`)).join("\n");
  };
  if (r.ingredients?.length) out.push("", "INGREDIENTS", list(r.ingredients, false));
  if (r.steps?.length) out.push("", "STEPS", list(r.steps, true));
  if (r.notes) out.push("", "NOTES", r.notes);
  if (safeUrl(r.source_url)) out.push("", `Original recipe: ${r.source_url}`);
  out.push("", `— From the family recipe box (added by ${nameOf(r.created_by)})`);
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

// Gets the recipe's pictures ready as files: dish photos first, then recipe cards (up to 4)
async function recipeFiles(r) {
  const paths = [...listOf(r.photos), ...listOf(r.card_photos)].slice(0, 4);
  const files = [];
  for (const [i, p] of paths.entries()) {
    try {
      const { data } = await sb.storage.from(BUCKET).download(p);
      if (!data) continue;
      const ext = (p.split(".").pop() || "jpg").toLowerCase();
      const name = `${r.title.replace(/[^\p{L}\p{N} ]+/gu, "").trim().slice(0, 40) || "Recipe"} ${i + 1}.${ext}`;
      files.push(new File([data], name, { type: data.type || "image/jpeg" }));
    } catch {}
  }
  return files;
}

async function shareRecipe(r) {
  const title = r.title, text = recipeText(r);
  if (!navigator.share) {
    try { await navigator.clipboard.writeText(text); toast("Recipe copied — paste it into a text or email."); }
    catch { toast("Sharing isn't available on this device."); }
    return;
  }
  const hasPics = listOf(r.photos).length + listOf(r.card_photos).length > 0;
  let files = [];
  if (hasPics && navigator.onLine) {
    const ready = recipeFiles(r); // start getting the pictures while you choose
    if (await ask("Send the pictures too?", "With pictures", "Just the recipe")) {
      toast("Getting the pictures ready…");
      files = await ready;
      if (files.length && !(navigator.canShare && navigator.canShare({ files }))) files = [];
    }
  }
  const data = files.length ? { title, text, files } : { title, text };
  try {
    await navigator.share(data);
  } catch (err) {
    if (err?.name === "AbortError") return; // you closed the Share menu
    // The pictures took a while, and the phone wants one more tap before sharing
    if (err?.name === "NotAllowedError" && (await ask("The pictures are ready.", "Share now", "Cancel"))) {
      try { await navigator.share(data); } catch {}
      return;
    }
    toast("Couldn't open the Share menu. Try again.");
  }
}
