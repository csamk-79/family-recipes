// Family Recipes — kitchen timers (tap a time in a step to start one)

let timers = store.get("timers", []); // { id, label, end, rang }
let audioCtx = null;

// Finds times in a step, e.g. "bake 25-30 minutes", "simmer 1 hour 15 minutes", "rest 10 mins"
function stepTimers(text) {
  const re = /(\d+\s+\d+\/\d+|\d+\/\d+|\d+\s*[½¼¾]|[½¼¾]|\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*\d+(?:\.\d+)?)?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/gi;
  const unit = (u) => (/^h/i.test(u) ? 3600 : /^m/i.test(u) ? 60 : 1);
  const val = (t) => {
    let m;
    if ((m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
    if ((m = t.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
    if ((m = t.match(/^(\d*)\s*([½¼¾])$/))) return (+m[1] || 0) + { "½": 0.5, "¼": 0.25, "¾": 0.75 }[m[2]];
    return parseFloat(t);
  };
  const found = [];
  let m, last = null;
  while ((m = re.exec(text))) {
    const secs = Math.round(val(m[1]) * unit(m[2]));
    // "1 hour 30 minutes" / "1 hour and 30 minutes" → one timer
    if (last && unit(m[2]) < last.u && /^\s*(and\s*)?$/i.test(text.slice(last.endAt, m.index))) {
      last.secs += secs; last.u = unit(m[2]); last.endAt = re.lastIndex; continue;
    }
    if (secs > 0 && secs <= 86400) { last = { secs, u: unit(m[2]), endAt: re.lastIndex }; found.push(last); }
  }
  return [...new Set(found.map((f) => f.secs))];
}

function fmtDur(s) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return [h && `${h} hr`, m && `${m} min`, sec && `${sec} sec`].filter(Boolean).join(" ") || "0 min";
}
function clock(s) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

function startTimer(secs, label) {
  try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch {}
  timers.push({ id: String(Date.now()), label, end: Date.now() + secs * 1000, rang: 0 });
  store.set("timers", timers);
  drawTimers();
  toast(`⏱ Timer started: ${fmtDur(secs)}`);
}

function beep() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.35, 0.7].forEach((t) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.4, audioCtx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + t + 0.3);
      o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + 0.3);
    });
  } catch {}
  try { navigator.vibrate?.([400, 200, 400, 200, 400]); } catch {}
}

function drawTimers() {
  let tray = $("#timers");
  if (!tray) {
    tray = document.createElement("div");
    tray.id = "timers"; tray.className = "timers no-print";
    document.body.append(tray);
    tray.addEventListener("click", (e) => {
      const b = e.target.closest("[data-x]"); if (!b) return;
      timers = timers.filter((t) => t.id !== b.dataset.x);
      store.set("timers", timers); drawTimers();
    });
  }
  tray.hidden = !timers.length;
  // Only rebuild when timers are added, removed or finish, so buttons stay put while you tap them
  const left = (t) => Math.max(0, Math.ceil((t.end - Date.now()) / 1000));
  const key = timers.map((t) => t.id + (left(t) ? "" : "!")).join();
  if (tray.dataset.key !== key) {
    tray.dataset.key = key;
    tray.innerHTML = timers.map((t) => `<div class="timer ${left(t) ? "" : "done"}" data-id="${t.id}"><span class="tl">${esc(t.label)}</span><b></b>
      <button data-x="${t.id}" aria-label="${left(t) ? "Cancel timer" : "Dismiss"}">${left(t) ? "✕" : "OK"}</button></div>`).join("");
  }
  timers.forEach((t) => { const b = tray.querySelector(`[data-id="${t.id}"] b`); if (b) b.textContent = left(t) ? clock(left(t)) : "Done! ⏰"; });
}

setInterval(() => {
  if (!timers.length) return;
  let changed = false;
  for (const t of timers) {
    const over = Date.now() - t.end;
    // ring when it finishes, then again every 15 seconds (up to 4 times) until you tap OK
    if (over >= 0 && t.rang < 4 && over >= t.rang * 15000) { t.rang++; beep(); changed = true; }
  }
  if (changed) store.set("timers", timers);
  drawTimers();
}, 1000);
drawTimers();
