// Family Recipes — backup (download every recipe and photo) and restore

const JSZIP_URL = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm";
let backupFile = null;

const backupHtml = () => `
  <section class="card set">
    <h2 class="sec">Backup</h2>
    <p class="meta">Download every recipe and photo — including the original recipe cards — to keep on your phone. Good to do every so often.</p>
    <button type="button" class="btn full" id="bkMake">💾 Make a backup</button>
    <button type="button" class="btn full" id="bkSave" hidden style="margin-top:8px">⬇️ Save backup file</button>
    <p class="status" id="bkMsg"></p>
    <label class="btn ghost full" style="margin-top:8px">↩️ Restore from a backup<input type="file" id="bkFile" accept=".zip,application/zip" hidden></label>
    <p class="hint">Restoring adds back any recipes and photos that are missing. It won't change recipes that are already in the app.</p>
  </section>`;

function setupBackup() {
  const msg = $("#bkMsg"), say = (t, cls = "status") => { msg.className = cls; msg.textContent = t; };
  $("#bkMake").addEventListener("click", async (e) => {
    if (!navigator.onLine) return say("You're offline — connect to make a backup.", "status err");
    e.target.disabled = true; $("#bkSave").hidden = true;
    try {
      const r = await makeBackup((t) => say(t));
      backupFile = new File([r.blob], `Family Recipes backup ${todayStr()}.zip`, { type: "application/zip" });
      say(`Ready: ${r.count} recipes and ${r.photos} photos (${(r.blob.size / 1048576).toFixed(1)} MB).${r.missing ? ` ${r.missing} photos couldn't be found.` : ""} Tap “Save backup file”.`, "status good");
      $("#bkSave").hidden = false;
    } catch { say("Couldn't make the backup. Check your connection and try again.", "status err"); }
    finally { e.target.disabled = false; }
  });
  $("#bkSave").addEventListener("click", () => saveBackupFile(backupFile).catch(() => {}));
  $("#bkFile").addEventListener("change", async (e) => {
    const file = e.target.files[0]; e.target.value = "";
    if (!file) return;
    if (!navigator.onLine) return say("You're offline — connect to restore.", "status err");
    if (!(await ask("Restore from this backup? Missing recipes and photos will be added back. Nothing already in the app will be changed.", "Restore"))) return;
    try { const n = await restoreBackup(file, (t) => say(t)); say(`Done! ${n} recipe${n === 1 ? "" : "s"} added back.`, "status good"); }
    catch (err) { say(err.message === "notbackup" ? "That file isn't a Family Recipes backup." : "Restore didn't finish. Check your connection and try again.", "status err"); }
  });
}

async function makeBackup(progress) {
  progress("Getting the latest recipes…");
  await loadAll();
  const { default: JSZip } = await import(JSZIP_URL);
  const zip = new JSZip();
  zip.file("recipes.json", JSON.stringify({ app: "Family Recipes", version: 1, made: new Date().toISOString(),
    people: state.names, recipes: state.recipes, cooks: state.cooks, favorites: state.favs }, null, 2));
  zip.file("All recipes.txt", recipesText());
  zip.file("READ ME.txt", `Family Recipes backup made ${new Date().toLocaleString()}.

All recipes.txt  - every recipe, easy to read or print
photos/          - finished-dish photos and the original recipe cards
recipes.json     - everything the app needs to restore

To restore: open the app, tap the gear (Settings), go to Backup, tap "Restore from a backup" and pick this file.
`);
  const paths = [...new Set(state.recipes.flatMap((r) => [...listOf(r.photos), ...listOf(r.card_photos)]))];
  let i = 0, missing = 0;
  for (const p of paths) {
    progress(`Saving photos… ${++i} of ${paths.length}`);
    const { data, error } = await sb.storage.from(BUCKET).download(p);
    if (error || !data) { missing++; continue; }
    zip.file("photos/" + p, data);
  }
  progress("Packing it all up…");
  const blob = await zip.generateAsync({ type: "blob" });
  return { blob, count: state.recipes.length, photos: paths.length - missing, missing };
}

function recipesText() {
  return state.recipes.map((r) => {
    let n = 0;
    return [
      r.title.toUpperCase(),
      `Added by ${nameOf(r.created_by)}`,
      listOf(r.categories).length ? `Categories: ${listOf(r.categories).join(", ")}` : "",
      [r.servings && `Serves: ${r.servings}`, r.total_time && `Time: ${r.total_time}`].filter(Boolean).join("   "),
      r.source_url ? `From: ${r.source_url}` : "",
      (r.ingredients || []).length ? "\nING
