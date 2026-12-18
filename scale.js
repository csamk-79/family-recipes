// Family Recipes — adjusting servings, and keeping the screen on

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
// What's being counted: "6 16oz bottles" → "16oz bottles", "Makes 24 cookies" → "cookies", "Serves 6" → "servings"
function servingsUnit(text) {
  const t = String(text || ""), m = t.match(new RegExp(`${NUM}(?:\\s*(?:-|–|\\bto\\b)\\s*${NUM})?`));
  const rest = m ? t.slice(m.index + m[0].length).replace(/^[\s:,.\-–]+/, "").trim() : "";
  return rest.slice(0, 30) || "servings";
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

// The ingredient list on the recipe page (lines starting with # are headings)
function renderIngredients(list, factor = 1) {
  let html = "", open = false;
  for (const s of list) {
    if (isHeading(s)) { if (open) html += "</ul>"; html += `<h3 class="sub">${esc(headingText(s))}</h3>`; open = false; }
    else { if (!open) { html += `<ul class="ing">`; open = true; } html += `<li>${scaleLine(s, factor)}</li>`; }
  }
  return html + (open ? "</ul>" : "");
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
