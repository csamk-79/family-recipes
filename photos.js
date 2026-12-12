// Family Recipes — photos: finished-dish pictures and original recipe cards

const BUCKET = "recipe-photos";
const urlCache = {}; // path -> { url, exp }
const listOf = (v) => { try { const a = typeof v === "string" ? JSON.parse(v || "[]") : v; return Array.isArray(a) ? a : []; } catch { return []; } };

// Photos are private, so we ask for temporary links to show them
async function photoUrls(paths) {
  const now = Date.now();
  const need = paths.filter((p) => !(urlCache[p] && urlCache[p].exp > now));
  if (need.length && navigator.onLine) {
    try {
      const { data } = await sb.storage.from(BUCKET).createSignedUrls(need, 60 * 60 * 24);
      (data || []).forEach((d) => { if (d.signedUrl) urlCache[d.path] = { url: d.signedUrl, exp: now + 23 * 3600e3 }; });
    } catch {}
  }
  return Object.fromEntries(paths.map((p) => [p, urlCache[p]?.url || ""]));
}

// Fill in every <img data-path> (and its link) inside an element
async function showPhotos(root) {
  const imgs = [...root.querySelectorAll("img[data-path]")];
  if (!imgs.length) return;
  const urls = await photoUrls(imgs.map((i) => i.dataset.path));
  imgs.forEach((i) => {
    const u = urls[i.dataset.path];
    if (!u) return;
    i.src = u;
    const a = i.closest("a[data-full]");
    if (a) a.href = u;
  });
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const u = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(u); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(u); reject(new Error("can't read image")); };
    img.src = u;
  });
}
// Makes a smaller JPEG copy (dish photos don't need full camera size)
async function toJpeg(file, maxSide, quality) {
  try {
    const img = await loadImage(file);
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", quality));
    return blob || file;
  } catch { return file; }
}

async function uploadPhoto(file, kind) {
  let blob = file;
  if (kind === "dish") blob = await toJpeg(file, 1600, 0.85);
  // Recipe cards keep the original picture; only odd formats (like iPhone HEIC) are converted so every phone can open them
  else if (!/^image\/(jpeg|png|webp)$/.test(file.type)) blob = await toJpeg(file, 100000, 0.95);
  const type = blob.type || "image/jpeg";
  const ext = { "image/png": "png", "image/webp": "webp" }[type] || "jpg";
  const path = `${kind}/${crypto.randomUUID()}.${ext}`;
  const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: type, cacheControl: "31536000" });
  if (error) throw error;
  return path;
}

async function removePhotos(paths) {
  if (!paths.length) return;
  try { await sb.storage.from(BUCKET).remove(paths); } catch {}
}

// The photo picker used in the edit form. Keeps the list in a hidden form field.
function photoPicker(f, name, kind, added) {
  const box = $(`#pick-${name}`), input = box.querySelector("input[type=file]"), thumbs = box.querySelector(".thumbs");
  const get = () => listOf(f[name].value);
  const set = (list) => { f[name].value = JSON.stringify(list); f.dispatchEvent(new Event("input")); draw(); };
  function draw() {
    thumbs.innerHTML = get().map((p) => `<div class="thumb"><img data-path="${esc(p)}" alt=""><button type="button" data-rm="${esc(p)}" aria-label="Remove">×</button></div>`).join("");
    showPhotos(thumbs);
    if (kind === "card") cardButton(f, box);
  }
  thumbs.addEventListener("click", async (e) => {
    const p = e.target.closest("[data-rm]")?.dataset.rm; if (!p) return;
    if (await ask(kind === "card" ? "Remove this recipe card picture?" : "Remove this photo?", "Remove", "Keep")) set(get().filter((x) => x !== p));
  });
  input.addEventListener("change", async () => {
    const files = [...input.files]; input.value = "";
    if (!files.length) return;
    if (!navigator.onLine) { toast("You're offline — connect to add pictures."); return; }
    const note = box.querySelector(".status");
    for (let i = 0; i < files.length; i++) {
      note.className = "status"; note.textContent = `Uploading ${files.length > 1 ? `${i + 1} of ${files.length}` : ""}…`;
      try { const p = await uploadPhoto(files[i], kind); added.push(p); set([...get(), p]); }
      catch { note.className = "status err"; note.textContent = "That picture didn't upload. Check your connection and try again."; return; }
    }
    note.textContent = "";
    if (kind === "card") readCard(f, box); // fill in the recipe from the card automatically
  });
  draw();
  return draw;
}

const pickerHtml = (name, title, hint) => `
  <div class="field" id="pick-${name}">
    <span class="lbl">${title} <span style="font-weight:400;color:var(--muted)">(optional)</span></span>
    <p class="hint" style="margin:0 0 8px">${hint}</p>
    <div class="thumbs"></div>
    <label class="btn ghost">📷 Add picture<input type="file" accept="image/*" multiple hidden></label>
    <div class="status"></div>
    <input type="hidden" name="${name}">
  </div>`;
