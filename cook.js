// Family Recipes — cooking view (the recipe page you cook from)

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
      ${listOf(r.categories).length ? `<div class="badges" style="margin:-4px 0 12px">${listOf(r.categories).map((c) => `<span>${catIcon(c)} ${esc(c)}</span>`).join("")}</div>` : ""}
      <div class="actions no-print">
        <button class="btn ghost" id="fav"></button>
        <button class="btn ghost madeBtn" id="made"></button>
        <button class="btn ghost" id="print" aria-label="Print">🖨 Print</button>
      </div>
      <div class="social" id="social"></div>
      <div class="chips">
        ${ings.length ? `<span class="chip scaler">🍽 <button id="sDown" aria-label="Fewer">−</button><input id="sVal" inputmode="decimal" value="${fmtNum(want)}"><button id="sUp" aria-label="More">+</button> ${base ? esc(servingsUnit(r.servings)) : "× batch"}</span>` : r.servings ? `<span class="chip">🍽 ${esc(r.servings)}</span>` : ""}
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
        : `<button class="step ${checks.has(i) ? "done" : ""}" data-i="${i}"><span class="num">${checks.has(i) ? "✓" : ++n}</span><span class="txt">${esc(s)}${stepTimers(s).map((secs) => ` <span class="tbtn" role="button" data-secs="${secs}">⏱ ${fmtDur(secs)}</span>`).join("")}</span></button>`).join("")}</div>
      <div class="alldone" id="alldone" ${total && doneCount === total ? "" : "hidden"}>All done — enjoy! 🎉
        <button class="btn madeBtn no-print" id="made2" style="display:flex;margin:10px auto 0"></button></div>
      ${total ? `<button class="btn ghost full" id="reset" style="margin-top:6px">Start over (uncheck all)</button>` : ""}

      ${r.notes ? `<h2 class="sec">Notes</h2><div class="notes">${linkify(r.notes)}</div>` : ""}
      ${cardsOnly ? "" : cardHtml}

      <label class="toggle"><input type="checkbox" id="awake" ${awake ? "checked" : ""}> Keep screen on while cooking</label>
    </div>`;

  $("#back").addEventListener("click", () => (history.length > 1 ? history.back() : go("#/", true)));
  $("#steps").addEventListener("click", (e) => {
    const tb = e.target.closest(".tbtn");
    if (tb) { // tapping a time starts a timer instead of checking off the step
      const text = steps[+tb.closest(".step").dataset.i];
      startTimer(+tb.dataset.secs, `${r.title} · ${text.length > 40 ? text.slice(0, 40) + "…" : text}`);
      return;
    }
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
  $("#fav").addEventListener("click", () => toggleFav(r));
  document.querySelectorAll(".madeBtn").forEach((b) => b.addEventListener("click", () => markMade(r)));
  $("#print").addEventListener("click", () => window.print());
  updateSocial(r);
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
