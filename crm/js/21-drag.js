"use strict";
/* ================= calendar: drag an appointment to reschedule it =================
   Mouse: press and drag. Touch: hold for a moment, then drag (a quick swipe still scrolls).
   Times snap to 15 minutes and nothing is saved until it is confirmed. Day view can also move to
   another person; week view moves to another day and keeps the person. */
const DRAG = { id: "", on: false, timer: 0, scroller: 0, justDragged: false };
const calDragging = () => DRAG.on;
const SNAP = 15;

document.addEventListener("pointerdown", (e) => {
  const ev = e.target.closest && e.target.closest(".cal-col .ev");
  if (!ev || e.button !== 0 || !e.isPrimary) return;
  dragDrop();
  const box = ev.getBoundingClientRect();
  Object.assign(DRAG, { id: ev.dataset.id, el: ev, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, grab: e.clientY - box.top, touch: e.pointerType === "touch", to: null, justDragged: false });
  if (DRAG.touch) DRAG.timer = setTimeout(dragStart, 350);
});

function dragStart() {
  if (!DRAG.id || !DRAG.el.isConnected) return dragDrop();
  DRAG.on = true;
  DRAG.ghost = DRAG.el.cloneNode(true);
  DRAG.ghost.removeAttribute("data-act");
  DRAG.ghost.classList.add("ev-ghost");
  DRAG.ghost.style.left = "2px";
  DRAG.ghost.style.width = "calc(100% - 4px)";
  DRAG.ghost.insertAdjacentHTML("afterbegin", '<span class="ev-when"></span>');
  DRAG.el.classList.add("ev-moving");
  document.body.classList.add("cal-dragging");
  DRAG.scroller = setInterval(dragScroll, 40);
  dragPlace();
}

/* near an edge of the calendar, scroll it */
function dragScroll() {
  const cal = DRAG.el.closest(".cal");
  if (!cal) return;
  const r = cal.getBoundingClientRect(), edge = 46;
  const dx = DRAG.px > r.right - edge ? 12 : DRAG.px < r.left + edge + 56 ? -12 : 0;
  const dy = DRAG.py > r.bottom - edge ? 12 : DRAG.py < r.top + edge + 60 ? -12 : 0;
  if (dx || dy) { cal.scrollBy(dx, dy); dragPlace(); }
}

function dragPlace() {
  const a = DB.appointments.find((x) => x.id === DRAG.id), cal = DRAG.el.closest(".cal");
  if (!a || !cal) return;
  const frame = cal.getBoundingClientRect();
  const inside = DRAG.px >= frame.left && DRAG.px <= frame.right && DRAG.py >= frame.top && DRAG.py <= frame.bottom;
  const col = inside && $$(".cal-col", cal).find((c) => { const r = c.getBoundingClientRect(); return DRAG.px >= r.left && DRAG.px < r.right; });
  if (!col) { DRAG.to = null; DRAG.ghost.remove(); return; }
  const r = col.getBoundingClientRect(), h0 = +cal.dataset.h0;
  const length = Math.max(SNAP, Math.round((new Date(a.end || a.start) - new Date(a.start)) / 60000) || 30);
  const last = h0 * 60 + Math.round((r.height / HH) * 60) - length;
  let min = h0 * 60 + Math.round((((DRAG.py - DRAG.grab - r.top) / HH) * 60) / SNAP) * SNAP;
  min = Math.max(h0 * 60, Math.min(min, last));
  const time = String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");
  const start = fromIst(col.dataset.date, time);
  DRAG.to = { start, end: new Date(new Date(start).getTime() + length * 60000).toISOString(), staffId: col.dataset.staff || a.staffId };
  DRAG.ghost.style.top = ((min - h0 * 60) / 60) * HH + "px";
  $(".ev-when", DRAG.ghost).textContent = fmtTime(start);
  if (DRAG.ghost.parentNode !== col) col.appendChild(DRAG.ghost);
}

document.addEventListener("pointermove", (e) => {
  if (!DRAG.id) return;
  DRAG.px = e.clientX; DRAG.py = e.clientY;
  if (DRAG.on) return dragPlace();
  const moved = Math.hypot(e.clientX - DRAG.x, e.clientY - DRAG.y);
  if (DRAG.touch) { if (moved > 8) dragDrop(); } // a swipe: let the page scroll
  else if (moved > 5) dragStart();
});
document.addEventListener("touchmove", (e) => { if (DRAG.on) e.preventDefault(); }, { passive: false });
document.addEventListener("contextmenu", (e) => { if (DRAG.id && DRAG.touch) e.preventDefault(); });

function dragDrop() {
  clearTimeout(DRAG.timer); clearInterval(DRAG.scroller);
  if (DRAG.ghost) DRAG.ghost.remove();
  if (DRAG.el) DRAG.el.classList.remove("ev-moving");
  document.body.classList.remove("cal-dragging");
  Object.assign(DRAG, { id: "", on: false, ghost: null, to: null });
}

document.addEventListener("pointerup", () => {
  if (!DRAG.on) return dragDrop();
  const id = DRAG.id, to = DRAG.to;
  DRAG.justDragged = true; // the click that follows must not open the appointment
  setTimeout(() => (DRAG.justDragged = false), 50);
  dragDrop();
  render(); // shows anything that changed elsewhere while dragging
  if (to) askMove(id, to);
});
document.addEventListener("pointercancel", () => dragDrop());
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && DRAG.id) dragDrop(); });
window.addEventListener("click", (e) => { if (DRAG.justDragged) { e.stopPropagation(); e.preventDefault(); DRAG.justDragged = false; } }, true);

function askMove(id, to) {
  const a = DB.appointments.find((x) => x.id === id);
  if (!a || (a.start === to.start && a.staffId === to.staffId)) return;
  const was = a.start + a.staffId;
  const when = (iso, staffId) => `${fmtDate(iso)}, ${fmtTime(iso)} with ${staffName(staffId)}`;
  const clash = DB.appointments.find((x) => x.id !== a.id && x.staffId === to.staffId && !["cancelled", "no-show"].includes(x.status) && x.start < to.end && (x.end || x.start) > to.start);
  const away = unavailableWhy(to.staffId, to.start, to.end);
  const warn = [clash ? `${staffName(to.staffId)} already has ${personName(clash)} at ${fmtTime(clash.start)}.` : "", away ? `${staffName(to.staffId)} is not available then (${away}).` : ""].filter(Boolean).join(" ");
  const m = openModal(`<h2>Move ${esc(personName(a))}'s appointment?</h2>
    <dl class="kv" style="margin:12px 0"><dt>From</dt><dd>${esc(when(a.start, a.staffId))}</dd><dt>To</dt><dd><b class="ink">${esc(when(to.start, to.staffId))}</b></dd></dl>
    ${warn ? `<div class="warnbox">${esc(warn)}</div>` : ""}
    <div class="actions"><button class="btn" data-act="close">Cancel</button><button class="btn primary" id="mv-yes">${warn ? "Move anyway" : "Move"}</button></div>`, "narrow");
  $("#mv-yes", m).onclick = () => {
    closeModal();
    const rec = DB.appointments.find((x) => x.id === id);
    if (!rec || rec.start + rec.staffId !== was) { toast("This appointment was changed by someone else. Nothing was moved.", true); return render(); }
    rec.moved = [...(rec.moved || []), { from: rec.start, doctor: rec.staffId, at: new Date().toISOString() }];
    // a new time has to be confirmed again; a visit already under way keeps its status
    if (rec.start !== to.start && ["confirmed", "no-show", "cancelled"].includes(rec.status)) rec.status = "scheduled";
    Object.assign(rec, to);
    if (rec.leadId) recomputeLeadStage(getLead(rec.leadId));
    save(); toast("Appointment rescheduled"); render();
  };
}
