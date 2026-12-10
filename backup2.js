// Family Recipes — backup part 2: readable text copy, saving the file, and restoring

function recipesText() {
  return state.recipes.map((r) => {
    let n = 0;
    return [
      r.title.toUpperCase(),
      `Added by ${nameOf(r.created_by)}`,
      listOf(r.categories).length ? `Categories: ${listOf(r.categories).join(", ")}` : "",
      [r.servings && `Serves: ${r.servings}`, r.total_time && `Time: ${r.total_time}`].filter(Boolean).join("   "),
      r.source_url ? `From: ${r.source_url}` : "",
      (r.ingredients || []).length ? "\nINGREDIENTS\n" + r.ingredients.map((s) => (isHeading(s) ? `\n${headingText(s)}:` : `- ${s}`)).join("\n") : "",
      (r.steps || []).length ? "\nSTEPS\n" + r.steps.map((s) => (isHeading(s) ? `\n${headingText(s)}:` : `${++n}. ${s}`)).join("\n") : "",
      r.notes ? `\nNOTES\n${r.notes}` : "",
      listOf(r.card_photos).length ? `\n(Original recipe card: ${listOf(r.card_photos).map((p) => "photos/" + p).join(", ")})` : "",
    ].filter(Boolean).join("\n");
  }).join("\n\n------------------------------------------------\n\n");
}

async function saveBackupFile(file) {
  if (!file) return;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], title: file.name }); // then "Save to Files"
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast("Saved to your Downloads");
}

async function restoreBackup(file, progress) {
  const { default: JSZip } = await import(JSZIP_URL);
  let zip;
  try { zip = await JSZip.loadAsync(file); } catch { throw new Error("notbackup"); }
  const j = zip.file("recipes.json");
  if (!j) throw new Error("notbackup");
  const data = JSON.parse(await j.async("string"));
  const photos = Object.values(zip.files).filter((f) => !f.dir && f.name.startsWith("photos/"));
  let i = 0;
  for (const f of photos) {
    progress(`Putting photos back… ${++i} of ${photos.length}`);
    const path = f.name.slice(7), ext = path.split(".").pop().toLowerCase();
    const type = { png: "image/png", webp: "image/webp" }[ext] || "image/jpeg";
    const { error } = await sb.storage.from(BUCKET).upload(path, await f.async("blob"), { contentType: type, cacheControl: "31536000" });
    if (error && !/exist|duplicate/i.test(error.message)) throw error; // already there is fine
  }
  progress("Putting recipes back…");
  const have = new Set(state.recipes.map((r) => r.id));
  const cols = ["id", "title", "source_url", "ingredients", "steps", "notes", "servings", "total_time", "image_url",
    "photos", "card_photos", "categories", "created_by", "created_at"];
  const rows = (data.recipes || []).filter((r) => r.id && r.title && !have.has(r.id))
    .map((r) => Object.fromEntries(cols.filter((c) => r[c] !== undefined).map((c) => [c, r[c]])));
  if (rows.length) {
    const { error } = await sb.from("recipes").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
    if (error) throw error;
  }
  // Your own "made it" and favorites come back too (each person's are their own)
  const mineCooks = (data.cooks || []).filter((c) => c.user_id === myId());
  const mineFavs = (data.favorites || []).filter((f) => f.user_id === myId());
  if (mineCooks.length) await sb.from("cooks").upsert(mineCooks, { onConflict: "id", ignoreDuplicates: true });
  if (mineFavs.length) await sb.from("favorites").upsert(mineFavs, { onConflict: "recipe_id,user_id", ignoreDuplicates: true });
  await loadAll();
  return rows.length;
}
