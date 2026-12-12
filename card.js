// Family Recipes — read a recipe card picture and fill in the form (uses the "read-card" function)

// Extra category, added right after Sides
if (!CATEGORIES.some(([n]) => n === "Sauces & Dressings"))
  CATEGORIES.splice(CATEGORIES.findIndex(([n]) => n === "Sides") + 1, 0, ["Sauces & Dressings", "🫙"]);

const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => resolve(String(fr.result).split(",")[1] || "");
  fr.onerror = reject;
  fr.readAsDataURL(blob);
});

// Sends the card pictures (up to 4: front, back…) to the card reader, then fills in the form
async function readCard(f, box) {
  const note = box.querySelector(".status"), btn = box.querySelector("#readCard");
  const paths = listOf(f.card_photos.value).slice(0, 4);
  if (!paths.length) return;
  if (!navigator.onLine) { note.className = "status err"; note.textContent = "You're offline — connect to read the card."; return; }
  if (btn) btn.disabled = true;
  note.className = "status"; note.textContent = "✨ Reading the card… (about 10–30 seconds)";
  try {
    const images = [];
    for (const p of paths) {
      const { data, error } = await sb.storage.from(BUCKET).download(p);
      if (error) throw error;
      const small = await toJpeg(data, 2000, 0.85); // smaller copy just for reading; the original stays as it is
      images.push({ mime: small.type || "image/jpeg", data: await blobToBase64(small) });
    }
    const { data, error } = await sb.functions.invoke("read-card", { body: { images } });
    if (error) throw error;
    const r = data?.recipe;
    if (!r) { note.className = "status err"; note.textContent = data?.error || "Couldn't read that card."; return; }
    if (!r.ingredients.length && !r.steps.length) {
      note.className = "status err"; note.textContent = "Couldn't find a recipe on that picture. Try a brighter, straight-on picture — or type it in below.";
      return;
    }
    if (f.title.value.trim() && !r.title) delete r.title;
    if (await fillRecipe(f, r, note, "card's")) {
      if (r.notes && !f.notes.value.trim()) { f.notes.value = r.notes; f.dispatchEvent(new Event("input")); }
      if ([...r.ingredients, ...r.steps].some((x) => x.includes("(?)"))) note.textContent += " Words marked (?) were hard to read.";
    }
  } catch {
    note.className = "status err"; note.textContent = "Couldn't reach the card reader. Tap ✨ Read card to try again.";
  } finally { if (btn) btn.disabled = false; }
}

// Adds the "Read card" button to the recipe card picker
function cardButton(f, box) {
  let btn = box.querySelector("#readCard");
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button"; btn.id = "readCard"; btn.className = "btn ghost"; btn.style.marginLeft = "8px";
    btn.textContent = "✨ Read card";
    btn.addEventListener("click", () => readCard(f, box));
    box.querySelector("label.btn").after(btn);
  }
  btn.style.display = listOf(f.card_photos.value).length ? "" : "none";
}
