// Family Recipes — turn pasted recipe text into title, ingredients and steps

// Reads plain recipe text (copied from a website, an email, a note…) and sorts it out.
function parseRecipeText(raw) {
  const tidy = (s) => s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")                 // pictures
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")              // links → just their words
    .replace(/[*_`]{1,3}/g, "")                           // bold / italics marks
    .replace(/^\s*(#{1,6}|>|[-•*▢☐□✓✔]|\d+[.)])\s*/, "")  // bullets, numbers, headings
    .replace(/^(step\s*\d+[:.)]?)\s*/i, "")
    .replace(/\s+/g, " ").trim();
  const isHead = (s, re) => re.test(s.replace(/[:.]$/, "").trim()) && s.length < 40;
  const ING = /^(ingredients?|what you('|’)?ll need|you will need|you('|’)?ll need)$/i;
  const DIR = /^(instructions?|directions?|method|steps|preparation|how to make( it)?)$/i;
  const END = /^(notes?|recipe notes|nutrition( facts| information)?|equipment|tips|video|did you make|course|cuisine|keyword|calories|storage|faq|related|more recipes)\b/i;
  const JUNK = /^(print( recipe)?|pin( recipe)?|rate( this)?( recipe)?|save( recipe)?|jump to|share|email|cook mode|prevent your screen|\d+(\.\d+)? (from|stars?)|1x|2x|3x|us customary|metric|ad|advertisement)\b/i;

  let lines = String(raw || "").replace(/\r/g, "").split("\n").map((l) => ({ raw: l, t: tidy(l) }));
  // Reader output starts with "Title: …" / "Markdown Content:"
  let title = "";
  const tl = lines.find((l) => /^Title:\s*/i.test(l.raw));
  if (tl) title = tl.raw.replace(/^Title:\s*/i, "").replace(/\s*[|–—-]\s*[^|–—-]+$/, "").trim();
  const mc = lines.findIndex((l) => /^Markdown Content:/i.test(l.raw));
  if (mc >= 0) lines = lines.slice(mc + 1);
  lines = lines.filter((l) => l.t && !JUNK.test(l.t));

  const servLine = lines.find((l) => /^(serves|servings|yield|makes)\b/i.test(l.t));
  const servings = servLine ? servLine.t.replace(/^(serves|servings|yield|makes)\s*:?\s*/i, "").slice(0, 40) : "";

  // Use the LAST "Ingredients" heading that has "Instructions" after it (the recipe card, not the story above it)
  let ingAt = -1, dirAt = -1;
  for (let i = 0; i < lines.length; i++) {
    if (isHead(lines[i].t, ING)) {
      const d = lines.findIndex((l, j) => j > i && isHead(l.t, DIR));
      if (d > i) { ingAt = i; dirAt = d; }
    }
  }
  const asHeading = (s) => (/:$/.test(s) && s.length < 50) || /^for the\b/i.test(s) && s.length < 50 ? "# " + s.replace(/:$/, "") : s;
  let ingredients = [], steps = [];
  if (ingAt >= 0) {
    ingredients = lines.slice(ingAt + 1, dirAt).map((l) => asHeading(l.t));
    for (const l of lines.slice(dirAt + 1)) {
      if (isHead(l.t, END) || END.test(l.t) && l.t.length < 30) break;
      steps.push(asHeading(l.t));
    }
    if (!title) {
      const before = lines.slice(0, ingAt).map((l) => l.t).filter((t) => t.length < 90);
      title = before[before.length - 1] && before.length < 6 ? before[0] : (before[0] || "");
    }
  } else {
    // No headings: lines starting with an amount are ingredients, longer sentences are steps
    const amount = /^(\d|[½⅓⅔¼¾⅛]|a |an |one |two |three |pinch|dash|salt|pepper)/i;
    for (const l of lines) {
      if (!title && !amount.test(l.t) && l.t.length < 80) { title = l.t; continue; }
      if (amount.test(l.t) && l.t.length < 90 && !steps.length) ingredients.push(l.t);
      else if (l.t.length > 15) steps.push(l.t);
    }
  }
  const keep = (a, n) => a.filter((s) => s.replace(/^#\s*/, "").length > 1).slice(0, n);
  return { title: title.slice(0, 140), servings, ingredients: keep(ingredients, 80), steps: keep(steps, 60) };
}

const pasteHtml = () => `
  <div id="pasteBox" hidden style="margin-top:12px">
    <b>Paste the recipe text</b>
    <div class="hint" style="margin:4px 0 8px">On the website, press and hold to select the recipe (title down to the last step), tap Copy, then paste it here.</div>
    <textarea id="pasteText" rows="6" placeholder="Paste here…"></textarea>
    <div class="row" style="margin-top:8px"><button type="button" class="btn" id="pasteGo">✨ Fill in for me</button><button type="button" class="btn ghost" id="pasteClose">Close</button></div>
    <div class="status" id="pasteMsg"></div>
  </div>
  <button type="button" class="linkbtn" id="pasteOpen" style="margin-top:10px">📋 Or paste the recipe text instead</button>`;

function showPaste(open = true) {
  const box = $("#pasteBox"); if (!box) return;
  box.hidden = !open; $("#pasteOpen").hidden = open;
}

// Puts a sorted-out recipe into the form. Returns false if the person chose to keep what they had.
async function fillRecipe(f, r, msg, what) {
  if ((f.ingredients.value.trim() || f.steps.value.trim()) &&
      !(await ask(`Replace what's already typed with the ${what} recipe?`, "Replace", "Keep mine"))) { msg.textContent = ""; return false; }
  if (r.title) f.title.value = r.title;
  f.ingredients.value = listToLines(r.ingredients);
  f.steps.value = listToLines(r.steps);
  if (r.servings) f.servings.value = r.servings;
  if (r.total_time) f.total_time.value = r.total_time;
  if (r.image_url !== undefined) f.image_url.value = r.image_url || "";
  f.dispatchEvent(new Event("input"));
  const n = (a) => a.filter((s) => !isHeading(s)).length;
  msg.className = "status good";
  msg.textContent = `Filled in ${n(r.ingredients)} ingredients and ${n(r.steps)} steps. Look it over — fix anything in the wrong spot — then Save.`;
  return true;
}

function setupPaste(f) {
  $("#pasteOpen").addEventListener("click", () => { showPaste(true); $("#pasteText").focus(); });
  $("#pasteClose").addEventListener("click", () => showPaste(false));
  $("#pasteGo").addEventListener("click", async () => {
    const msg = $("#pasteMsg"), r = parseRecipeText($("#pasteText").value);
    if (!r.ingredients.length && !r.steps.length) { msg.className = "status err"; msg.textContent = "Couldn't find a recipe in that text. Try copying a bit more of the page."; return; }
    if (f.title.value.trim()) delete r.title; // keep a title that's already there
    if (await fillRecipe(f, r, msg, "pasted")) $("#pasteText").value = "";
  });
}
