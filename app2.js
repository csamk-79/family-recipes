// Family Recipes — part 2 of 2 (app.js is part 1)

/* ----- Cooking mode ----- */
function checksFor(r) {
  const sig = hash(listToLines(r.steps));
  const c = store.get("checks:" + r.id);
  return c && c.sig === sig ? new Set(c.done) : new Set();
}
function saveChecks(r, set) { store.set("checks:" + r.id, { sig: hash(listToLines(r.steps)), done: [...set] }); }

function renderCook(r) {
  state.view = "cook"; state.currentId = r.id;
  const checks = checksFor(r);
  const steps = r.steps || [], ings = r.ingredients || [];
  let n = 0;
  const total = steps.filter((s) => !isHeading(s)).length;
  const doneCount = steps.filter((s, i) => !isHeading(s) && checks.has(i)).length;
  const src = safeUrl(r.source_url), img = safeUrl(r.image_url);
  const awake = store.get("keepAwake", true);
  // Servings scaler: "base" is the number the recipe makes (from Serves); without one, scale by batches
  const base = firstNumber(r.servings);
  const one = base || 1;
  let want = store.get("scale:" + r.id) || one;
  const dish = listOf(r.photos), cards = listOf(r.card_photos);
  const cardsOnly = cards.length && !ings.length && !total; // a recipe that's just a picture of the card
  const cardHtml = cards.length ? `<h2 class="sec">📜 Original recipe card</h2>${cards.map((p) => `<a data-full target="_blank" rel="noopener"><img class="card-img" data-path="${esc(p)}" alt="Recipe card"></a>`).join("")}<p class="hint">Tap a card to open it full size and zoom in.</p>` : "";

  app.innerHTML = `
    <header class="top"><button class="iconbtn" id="back">‹ Back</button><h1></h1><a class="iconbtn" href="#/r/${r.id}/edit">Edit</a></header>
    <div class="wrap">
      ${dish.length ? `<div class="gallery">${dish.map((p) => `<a data-full target="_blank" rel="noopener"><img data-path="${esc(p)}" alt="Finished dish"></a>`).join("")}</div>${dish.length > 1 ? `<p class="hint" style="margin:-6px 0 10px">Swipe to see all ${dish.length} photos →</p>` : ""}`
        : img ? `<img class="hero" src="${esc(img)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}
      <h1 style="margin:0 0 4px;font-size:26px">${esc(r.title)}</h1>
      <p class="meta">Added by ${esc(nameOf(r.created_by))}</p>
      <div class="chips">
        ${ings.length ? `<span class="chip scaler">🍽 <button id="sDown" aria-label="Fewer">−</button><input id="sVal" inputmode="decimal" value="${fmtNum(want)}"><button id="sUp" aria-label="More">+</button> ${base ? "servings" : "× batch"}</span>` : r.servings ? `<span class="chip">🍽 ${esc(r.servings)}</span>` : ""}
        ${r.total_time ? `<span class="chip">⏱ ${esc(r.total_time)}</span>` : ""}
      </div>
      <p class="meta" id="sNote"></p>
      ${src ? `<a class="btn ghost full" href="${esc(src)}" target="_blank" rel="noopener">Open original website ↗</a>` : ""}

      ${cardsOnly ? cardHtml : ""}
      ${ings.length ? `<h2 class="sec">Ingredients</h2><div id="ings"></div>` : ""}

      ${cardsOnly ? "" : `<h2 class="sec">Steps</h2>`}
      ${total ? `<div class="progress"><span id="pc">${doneCount} of ${total} done</span><div class="bar"><i id="pb" style="width:${(doneCount / total) * 100}%"></i></div></div>` : `${cardsOnly ? "" : `<p class="meta">No steps yet — tap Edit to add them.</p>`}`}
      <div id="steps">${steps.map((s, i) => isHeading(s)
        ? `<h3 class="sub">${esc(headingText(s))}</h3>`
        : `<button class="step ${checks.has(i) ? "done" : ""}" data-i="${i}"><span class="num">${checks.has(i) ? "✓" : ++n}</span><span class="txt">${esc(s)}</span></button>`).join("")}</div>
      <p class="alldone" id="alldone" ${total && doneCount === total ? "" : "hidden"}>All done — enjoy! 🎉</p>
      ${total ? `<button class="btn ghost full" id="reset" style="margin-top:6px">Start over (uncheck all)</button>` : ""}

      ${r.notes ? `<h2 class="sec">Notes</h2><div class="notes">${linkify(r.notes)}</div>` : ""}
      ${cardsOnly ? "" : cardHtml}

      <label class="toggle"><input type="checkbox" id="awake" ${awake ? "checked" : ""}> Keep screen on while cooking</label>
    </div>`;

  $("#back").addEventListener("click", () => (history.length > 1 ? history.back() : go("#/", true)));
  $("#steps").addEventListener("click", (e) => {
    const b = e.target.closest(".step"); if (!b) return;
    const i = +b.dataset.i;
    checks.has(i) ? checks.delete(i) : checks.add(i);
    saveChecks(r, checks);
    // number shown = position among real steps
    let k = 0; for (let j = 0; j <= i; j++) if (!isHeading(steps[j])) k++;
    b.classList.toggle("done", checks.has(i));
    b.querySelector(".num").textContent = checks.has(i) ? "✓" : k;
    const d = steps.filter((s, j) => !isHeading(s) && checks.has(j)).length;
    $("#pc").textContent = `${d} of ${total} done`;
    $("#pb").style.width = (d / total) * 100 + "%";
    $("#alldone").hidden = d !== total;
  });
  $("#reset")?.addEventListener("click", () => { saveChecks(r, new Set()); renderCook(r); });

  const showIngredients = () => {
    if (!ings.length) return;
    const factor = want / one;
    $("#ings").innerHTML = renderIngredients(ings, factor);
    const changed = Math.abs(factor - 1) > 1e-9;
    $("#sNote").innerHTML = changed
      ? `Amounts adjusted from ${base ? esc(r.servings) : "1 batch"}. Amounts written in the steps aren't changed. <button class="linkbtn" id="sReset">Reset</button>`
      : "";
    $("#sReset")?.addEventListener("click", () => setWant(one));
  };
  const setWant = (v) => {
    const step = base ? 1 : 0.5;
    v = Math.max(step, Math.round(v / step) * step || step);
    want = v;
    if (Math.abs(v - one) < 1e-9) store.del("scale:" + r.id); else store.set("scale:" + r.id, v);
    $("#sVal").value = fmtNum(v);
    showIngredients();
  };
  if (ings.length) {
    $("#sDown").addEventListener("click", () => setWant(want - (base ? 1 : 0.5)));
    $("#sUp").addEventListener("click", () => setWant(want + (base ? 1 : 0.5)));
    $("#sVal").addEventListener("change", (e) => { const v = parseNum(e.target.value); setWant(v > 0 ? v : one); });
    $("#sVal").addEventListener("focus", (e) => e.target.select());
  }
  showIngredients();
  showPhotos(app);
  $("#awake").addEventListener("change", (e) => { store.set("keepAwake", e.target.checked); keepAwake(e.target.checked); });
  keepAwake(awake);
}

function renderIngredients(list, factor = 1) {
  let html = "", open = false;
  for (const s of list) {
    if (isHeading(s)) { if (open) html += "</ul>"; html += `<h3 class="sub">${esc(headingText(s))}</h3>`; open = false; }
    else { if (!open) { html += `<ul class="ing">`; open = true; } html += `<li>${scaleLine(s, factor)}</li>`; }
  }
  return html + (open ? "</ul>" : "");
}

/* ----- Scaling amounts ----- */
const FRACS = { "½": 1 / 2, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 1 / 4, "¾": 3 / 4, "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8 };
const NUM = "(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+\\s*[½⅓⅔¼¾⅛⅜⅝⅞]|[½⅓⅔¼¾⅛⅜⅝⅞]|\\d+(?:\\.\\d+)?|\\.\\d+)";
const QTY = new RegExp(`^(${NUM})(?:\\s*(?:-|–|\\bto\\b)\\s*(${NUM}))?`);

function parseNum(t) {
  t = String(t || "").trim();
  let m;
  if ((m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
  if ((m = t.match(/^(\d+)\/(\d+)$/))) return m[2] > 0 ? m[1] / m[2] : NaN;
  if ((m = t.match(/^(\d*)\s*([½⅓⅔¼¾⅛⅜⅝⅞])$/))) return (+m[1] || 0) + FRACS[m[2]];
  return parseFloat(t);
}
function firstNumber(text) {
  const m = String(text || "").match(new RegExp(NUM));
  const v = m ? parseNum(m[0]) : NaN;
  return v > 0 ? v : 0;
}
function fmtNum(v) {
  if (v >= 10) return String(Math.round(v * 2) / 2).replace(".5", "½");
  const whole = Math.floor(v + 1e-9), rest = v - whole;
  const nice = [[0, ""], [1 / 8, "⅛"], [1 / 6, "⅙"], [1 / 4, "¼"], [1 / 3, "⅓"], [3 / 8, "⅜"], [1 / 2, "½"], [5 / 8, "⅝"], [2 / 3, "⅔"], [3 / 4, "¾"], [5 / 6, "⅚"], [7 / 8, "⅞"], [1, ""]];
  let best = nice[0];
  for (const n of nice) if (Math.abs(rest - n[0]) < Math.abs(rest - best[0])) best = n;
  if (Math.abs(rest - best[0]) > 0.04) return String(Math.round(v * 100) / 100);
  const w = best[0] === 1 ? whole + 1 : whole;
  return best[1] ? (w ? w + best[1] : best[1]) : String(w);
}
// Scales the amount at the start of an ingredient line, e.g. "1 1/2 cups flour" or "2-3 cloves garlic"
function scaleLine(line, factor) {
  if (Math.abs(factor - 1) < 1e-9) return esc(line);
  const m = line.match(QTY);
  if (!m) return esc(line);
  const a = parseNum(m[1]);
  if (!(a > 0)) return esc(line);
  let out = fmtNum(a * factor);
  if (m[2]) { const b = parseNum(m[2]); if (b > 0) out += "–" + fmtNum(b * factor); }
  return `<b class="qty">${esc(out)}</b>${esc(line.slice(m[0].length))}`;
}

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && "wakeLock" in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}

/* ----- Edit mode ----- */
function renderEdit(r) {
  state.view = "edit"; state.currentId = r?.id || null;
  const draftKey = "draft:" + (r?.id || "new");
  const base = {
    title: r?.title || "", source_url: r?.source_url || "", servings: r?.servings || "", total_time: r?.total_time || "",
    ingredients: listToLines(r?.ingredients), steps: listToLines(r?.steps), notes: r?.notes || "", image_url: r?.image_url || "",
    photos: JSON.stringify(listOf(r?.photos)), card_photos: JSON.stringify(listOf(r?.card_photos)),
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
      </div>

      ${pickerHtml("card_photos", "📜 Original recipe card", "Have a handwritten card? Take a picture to keep the original — you can type it in below too, or not.")}

      <label class="field"><span>Title</span><input name="title" required maxlength="140" placeholder="e.g. Grandma's Apple Pie"></label>
      <div class="row">
        <label class="field"><span>Serves</span><input name="servings" maxlength="40" placeholder="e.g. 6"></label>
        <label class="field"><span>Time</span><input name="total_time" maxlength="40" placeholder="e.g. 1 hr 15 min"></label>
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
  const redraw = [photoPicker(f, "card_photos", "card", added), photoPicker(f, "photos", "dish", added)];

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

/* ---------------- start up ---------------- */
async function boot() {
  const hadCache = loadCache();
  if (hadCache && state.me) route();
  try { await loadAll(); }
  catch {
    if (!hadCache) { app.innerHTML = `<div class="wrap center"><p class="empty">Couldn't connect. Check your internet and try again.</p><button class="btn" onclick="location.reload()">Try again</button></div>`; return; }
  }
  subscribe();
  if (state.view !== "edit") route();
}

function setOnline() { document.body.classList.toggle("is-offline", !navigator.onLine); }
addEventListener("online", () => { setOnline(); refresh(); });
addEventListener("offline", setOnline);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (state.view === "cook" && store.get("keepAwake", true)) keepAwake(true);
  refresh(); // catch anything missed while the phone was asleep
});
setOnline();

if (SUPABASE_URL.startsWith("PASTE")) {
  app.innerHTML = `<div class="wrap center"><div class="logo">🔧</div><p style="text-align:center">Almost there! Paste your Supabase project URL and publishable key at the top of the script in <b>index.html</b>.</p></div>`;
} else (async () => {
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  sb = createClient(SUPABASE_URL, SUPABASE_KEY);
  sb.auth.onAuthStateChange((event, session) => {
    state.session = session;
    if (event === "SIGNED_OUT") {
      state.me = null; state.recipes = []; state.names = {};
      if (state.channel) { sb.removeChannel(state.channel); state.channel = null; }
      store.del("cache");
      go("#/", true);
    }
  });
  const { data } = await sb.auth.getSession();
  state.session = data.session;
  if (state.session) boot(); else route();
})();
