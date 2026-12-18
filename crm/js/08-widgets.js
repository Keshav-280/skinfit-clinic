"use strict";
/* ================= brand-styled date picker and multi-select =================
   The browser's own date pop-up and multi-choice list cannot be restyled, so these draw their own. */
let popEl = null;
function closePop() { if (popEl) { popEl.remove(); popEl = null; } }
document.addEventListener("mousedown", (e) => { if (popEl && !popEl.contains(e.target) && !e.target.closest('[data-act="dp"],[data-act="ms"]')) closePop(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePop(); });
window.addEventListener("hashchange", closePop);

const MON_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const IC_CAL = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
const IC_CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const IC_TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

function openPop(btn, build) {
  closePop();
  popEl = document.createElement("div"); popEl.className = "pop"; popEl._btn = btn; document.body.appendChild(popEl);
  build(popEl); placePop(btn);
}
function placePop(btn) {
  const r = btn.getBoundingClientRect(), w = popEl.offsetWidth, h = popEl.offsetHeight;
  let left = Math.min(Math.max(8, r.left), innerWidth - w - 8), top = r.bottom + 6;
  if (top + h > innerHeight - 8 && r.top - h - 6 > 8) top = r.top - h - 6;
  popEl.style.left = left + "px"; popEl.style.top = top + "px";
}

/* ---------- date picker ---------- */
function dpHtml(path, value, empty, clear) {
  return `<button type="button" class="inp dp ${value ? "has" : ""}" data-act="dp" data-path="${path}" data-val="${esc(value || "")}" data-clear="${clear ? 1 : 0}">${IC_CAL}<span>${value ? esc(fmtKey(value)) : esc(empty || "Choose date")}</span></button>`;
}
ACT.dp = (btn) => {
  if (popEl && popEl._btn === btn) return closePop();
  openPop(btn, (p) => {
    p._kind = "date"; p._path = btn.dataset.path; p._val = btn.dataset.val; p._clear = btn.dataset.clear === "1"; p._month = (p._val || todayKey()).slice(0, 7);
    p.addEventListener("click", (e) => {
      const nav = e.target.closest("[data-dpnav]"), day = e.target.closest("[data-day]");
      if (nav) { const [y, m] = p._month.split("-").map(Number); p._month = new Date(Date.UTC(y, m - 1 + +nav.dataset.dpnav, 1)).toISOString().slice(0, 7); drawDatePop(); }
      else if (day) { const path = p._path; closePop(); applyUi(path, day.dataset.day); }
      else if (e.target.closest("[data-dptoday]")) { const path = p._path; closePop(); applyUi(path, todayKey()); }
      else if (e.target.closest("[data-dpclear]")) { const path = p._path; closePop(); applyUi(path, ""); }
    });
    drawDatePop();
  });
};
function drawDatePop() {
  const p = popEl, [y, m] = p._month.split("-").map(Number), first = p._month + "-01", lead = (keyDow(first) + 6) % 7, days = new Date(y, m, 0).getDate(), today = todayKey();
  let cells = ""; for (let i = 0; i < lead; i++) cells += "<span></span>";
  for (let d = 1; d <= days; d++) { const k = p._month + "-" + String(d).padStart(2, "0"); cells += `<button type="button" data-day="${k}" class="dp-day ${k === p._val ? "sel" : ""} ${k === today ? "today" : ""}">${d}</button>`; }
  p.innerHTML = `<div class="dp-box"><div class="dp-head"><button type="button" data-dpnav="-1" aria-label="Previous month">&lsaquo;</button><b>${MON_LONG[m - 1]} ${y}</b><button type="button" data-dpnav="1" aria-label="Next month">&rsaquo;</button></div>
  <div class="dp-grid">${["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => `<span class="dp-dow">${d}</span>`).join("")}${cells}</div>
  <div class="dp-foot"><button type="button" data-dptoday>Today</button>${p._clear ? '<button type="button" data-dpclear>Clear</button>' : ""}</div></div>`;
}

/* ---------- multi-select: tick as many as you like ---------- */
function mselHtml(path, options, selected, allLabel, noun) {
  const n = selected.length, label = n === 0 ? allLabel : n === 1 ? (options.find((o) => o[0] === selected[0]) || [0, selected[0]])[1] : n + " " + noun;
  return `<button type="button" class="inp ms ${n ? "has" : ""}" data-act="ms" data-path="${path}" data-opts="${esc(JSON.stringify(options))}"><span>${esc(label)}</span>${IC_CHEV}</button>`;
}
ACT.ms = (btn) => {
  if (popEl && popEl._btn === btn) return closePop();
  openPop(btn, (p) => {
    p._kind = "multi"; p._path = btn.dataset.path; p._opts = JSON.parse(btn.dataset.opts);
    p.addEventListener("click", (e) => {
      const [a, b] = p._path.split("."), row = e.target.closest("[data-v]");
      if (row) { const arr = UI[a][b], i = arr.indexOf(row.dataset.v); if (i >= 0) arr.splice(i, 1); else arr.push(row.dataset.v); }
      else if (e.target.closest("[data-msclear]")) UI[a][b] = [];
      else return;
      if ("page" in UI[a]) UI[a].page = 0;
      render(); drawMsPop();
    });
    drawMsPop();
  });
}
function drawMsPop() {
  const p = popEl, [a, b] = p._path.split("."), sel = UI[a][b];
  p.innerHTML = `<div class="ms-list">${p._opts.map(([v, l]) => `<button type="button" class="ms-row" data-v="${esc(v)}"><span class="ms-box ${sel.includes(v) ? "on" : ""}">${IC_TICK}</span><span>${esc(l)}</span></button>`).join("")}</div><div class="dp-foot"><button type="button" data-msclear ${sel.length ? "" : "disabled"}>Clear</button></div>`;
  const btn = $(`[data-act="ms"][data-path="${p._path}"]`); if (btn) { p._btn = btn; placePop(btn); }
}
