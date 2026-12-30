"use strict";
/* ================= appointments: calendar + table + booking ================= */
const statusSelect = (a) => `<select class="sel" data-statuschange="${a.id}" style="padding:4px 10px;border-color:${STATUS_COLOR[a.status]};color:var(--ink);font-weight:600">${STATUSES.map(([k, l]) => `<option value="${k}" ${k === a.status ? "selected" : ""}>${l}</option>`).join("")}</select>`;
document.addEventListener("change", (e) => { const s = e.target.closest("[data-statuschange]"); if (s) setStatus(s.dataset.statuschange, s.value); });

function recomputeLeadStage(lead) {
  if (!lead || lead.stage === "came") return;
  const live = DB.appointments.some((a) => a.leadId === lead.id && a.status !== "cancelled");
  lead.stage = live ? "booked" : lead.stage === "tocall" ? "tocall" : "contacted";
}
/* changing the status. Checking in a lead turns them into a client (they have now visited). */
function setStatus(id, status, after) {
  const a = DB.appointments.find((x) => x.id === id); if (!a || a.status === status) return;
  const apply = () => { a.status = status; if (a.leadId) recomputeLeadStage(getLead(a.leadId)); save(); render(); if (after) after(); };
  if (a.leadId && ["check-in", "engaged", "check-out"].includes(status)) {
    const lead = getLead(a.leadId);
    const m = openModal(`<h2>${esc(clientName(lead))} has come to the clinic</h2><p>A person becomes a client only after they visit. Create their client record now?</p><div class="actions"><button class="btn" data-act="close">Not now</button><button class="btn primary" id="mk">Create client</button></div>`, "narrow");
    $("#mk", m).onclick = () => { closeModal(); clientForm({ lead, then: () => { a.status = status; save(); render(); if (after) after(); } }); };
    render(); // resets the dropdown that was just changed
    return;
  }
  apply();
}

/* ---------- page ---------- */
function pageAppointments() {
  const U = UI.appt; if (!U.date) U.date = todayKey();
  const head = `
  <div class="pagehead"><h1>Appointments</h1>${seg("apptview", [["calendar", "Calendar", "cal"], ["table", "Table", "table"]], U.view, "apptview")}<span class="grow"></span><button class="btn primary" data-act="newappt">+ Book appointment</button></div>`;
  return head + (U.view === "calendar" ? calendarView() : tableView());
}
ACT.apptview = (el) => { UI.appt.view = el.dataset.v; render(); };
ACT.newappt = () => apptForm({});

function tableView() {
  const U = UI.appt, q = U.q.toLowerCase();
  let rows = DB.appointments.filter((a) => {
    if (U.staffs.length && !U.staffs.includes(a.staffId)) return false;
    if (U.types.length && !U.types.includes(a.type)) return false;
    if (U.statuses.length && !U.statuses.includes(a.status)) return false;
    const d = dateKey(a.start); if (U.from && d < U.from) return false; if (U.to && d > U.to) return false;
    if (q && !(personName(a).toLowerCase().includes(q) || a.for.toLowerCase().includes(q) || digits((personOf(a) || {}).phone).includes(digits(q) || "x"))) return false;
    return true;
  }).sort((a, b) => b.start.localeCompare(a.start));
  const per = 40; U.page = Math.min(U.page, Math.max(0, Math.ceil(rows.length / per) - 1));
  const slice = rows.slice(U.page * per, (U.page + 1) * per);
  return `
  <div class="cal-bar">
    <div class="search">${ICON.search}<input data-ui="appt.q" id="ap-q" placeholder="Search client or treatment" value="${esc(U.q)}"></div>
    ${dpHtml("appt.from", U.from, "From date", true)}<span class="muted">to</span>${dpHtml("appt.to", U.to, "To date", true)}
    ${mselHtml("appt.staffs", staffList().map((s) => [s.id, s.name]), U.staffs, "All doctors", "doctors")}
    ${mselHtml("appt.types", ["Consultation", "Procedure", "Counselling"].map((t) => [t, t]), U.types, "All types", "types")}
    ${mselHtml("appt.statuses", STATUSES.map(([k, l]) => [k, l]), U.statuses, "All statuses", "statuses")}
    <button class="btn small" data-act="apptcsv">Download CSV</button>
  </div>
  <div class="tw"><table class="t"><thead><tr><th>Date</th><th>Client</th><th>Appointment for</th><th>Doctor</th><th>Appointment type</th><th>Status</th></tr></thead><tbody>
  ${slice.map((a) => `<tr class="row" data-act="openappt" data-id="${a.id}"><td class="nowrap">${fmtDate(a.start)}<br><small class="muted">${fmtTime(a.start)}</small></td><td><div class="person">${esc(personName(a))}${a.leadId ? ' <span class="tag warn">lead</span>' : ""}</div></td><td class="wrap">${forHtml(a)}</td><td>${esc(staffName(a.staffId))}</td><td><span class="tag" style="background:${TYPE_COLOR[a.type] || "var(--linen)"}">${esc(a.type)}</span></td><td>${statusSelect(a)}</td></tr>`).join("") || `<tr><td colspan="6"><div class="empty"><b>No appointments match</b>Change the filters.</div></td></tr>`}
  </tbody></table></div>${pager(rows.length, U.page, per, "appt")}`;
}
ACT.apptcsv = () => {
  const U = UI.appt; const rows = DB.appointments.slice().sort((a, b) => b.start.localeCompare(a.start));
  csvDownload("appointments.csv", ["Date", "Time", "Client", "Appointment for", "Doctor", "Type", "Status"], rows.map((a) => [fmtDate(a.start), fmtTime(a.start), personName(a), a.for, staffName(a.staffId), a.type, STATUS_LABEL[a.status]]));
};

/* ---------- calendar ---------- */
const HH = 62; // pixels per hour
function calendarView() {
  const U = UI.appt, week = U.cal === "week";
  const visStaff = staffList().filter((s) => !U.hidden || !U.hidden[s.id]);
  const days = week ? [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(weekStart(U.date), n)) : [U.date];
  const cols = week ? days.map((d) => ({ key: d, label: DOW[keyDow(d)], sub: String(+d.slice(8)), today: d === todayKey() })) : visStaff.map((s) => { const d = dayHours(s, U.date); return { key: s.id, label: s.name, sub: s.role + (d.off ? " · " + d.why : "") }; });
  const inView = DB.appointments.filter((a) => days.includes(dateKey(a.start)) && (week ? visStaff.some((s) => s.id === a.staffId) || !a.staffId : visStaff.some((s) => s.id === a.staffId)));
  let h0 = 8, h1 = 21; for (const a of inView) { const p = ist(a.start); if (p) { h0 = Math.min(h0, p.h); h1 = Math.max(h1, ist(a.end || a.start).h + 1); } }
  h1 = Math.min(24, h1);
  const title = week ? `${fmtKey(days[0])} – ${fmtKey(days[6])}` : `${DOW[keyDow(U.date)]}, ${fmtKey(U.date)}`;
  const tpl = `56px repeat(${cols.length},minmax(${week ? 120 : 160}px,1fr))`;
  const body = cols.map((col) => {
    const evs = inView.filter((a) => (week ? dateKey(a.start) === col.key : a.staffId === col.key)).sort((a, b) => a.start.localeCompare(b.start));
    // lay out overlapping appointments side by side
    const lanes = []; const place = new Map();
    for (const e of evs) { let l = lanes.findIndex((end) => end <= e.start); if (l < 0) { l = lanes.length; lanes.push(""); } lanes[l] = e.end || e.start; place.set(e.id, l); }
    const groups = []; let cur = [], curEnd = "";
    for (const e of evs) { if (cur.length && e.start >= curEnd) { groups.push(cur); cur = []; curEnd = ""; } cur.push(e); if ((e.end || e.start) > curEnd) curEnd = e.end || e.start; } if (cur.length) groups.push(cur);
    const width = new Map(); for (const g of groups) { const n = Math.max(...g.map((e) => place.get(e.id))) + 1; g.forEach((e) => width.set(e.id, n)); }
    const slots = []; for (let h = h0; h < h1; h++) for (const m of ["00", "30"]) {
      // grey when the person is not working then (in the week view: when nobody shown is working)
      const dk = week ? col.key : U.date, mins = h * 60 + (m === "30" ? 30 : 0);
      const off = week ? visStaff.length > 0 && visStaff.every((s) => slotOff(s, dk, mins)) : slotOff(ix().staff.get(col.key), dk, mins);
      slots.push(`<div class="slot${off ? " off" : ""}"${off && !week ? ` title="${esc(dayHours(ix().staff.get(col.key), dk).why || "Not working at this time")}"` : ""} data-act="slot" data-date="${week ? col.key : U.date}" data-time="${String(h).padStart(2, "0")}:${m}" data-label="${h % 12 || 12}:${m} ${h < 12 ? "AM" : "PM"}" data-staff="${week ? "" : col.key}"></div>`);
    }
    const html = evs.map((e) => {
      const p = ist(e.start), q = ist(e.end || e.start); const top = ((p.min - h0 * 60) / 60) * HH, dur = Math.max(20, (((q.min - p.min) || 30) / 60) * HH - 2); const n = width.get(e.id), l = place.get(e.id);
      const tall = dur >= 58, mid = dur >= 44, plain = e.for || "Not recorded";
      return `<div class="ev s-${e.status}" style="top:${top}px;height:${dur}px;left:calc(${(l / n) * 100}% + 2px);width:calc(${100 / n}% - 4px)" data-act="openappt" data-id="${e.id}" title="${esc(personName(e) + " · " + STATUS_LABEL[e.status] + " · " + plain)}"><b>${esc(personName(e))}</b><div class="ev-line">${esc(plain)}</div>${mid ? `<div class="ev-line">${fmtTime(e.start)}${tall ? " · " + esc(STATUS_LABEL[e.status]) : ""}</div>` : ""}</div>`;
    }).join("");
    const now = col.key === todayKey() || (!week) ? "" : "";
    return `<div class="cal-col" data-date="${week ? col.key : U.date}" data-staff="${week ? "" : col.key}">${slots.join("")}${html}</div>`;
  }).join("");
  const nowMin = ist(new Date().toISOString()).min, showNow = days.includes(todayKey()) && nowMin >= h0 * 60 && nowMin <= h1 * 60;
  const times = []; for (let h = h0; h < h1; h++) times.push(`<div>${h % 12 || 12} ${h < 12 ? "AM" : "PM"}</div>`);
  return `
  <div class="cal-bar">
    <button class="btn small" data-act="calnav" data-d="-1">&lsaquo;</button><button class="btn small" data-act="calnav" data-d="0">Today</button><button class="btn small" data-act="calnav" data-d="1">&rsaquo;</button>
    ${dpHtml("appt.date", U.date, "Choose date", false)}
    <span class="cal-title">${title}</span><span class="grow" style="flex:1"></span>
    ${seg("calmode", [["day", "Day", "day"], ["week", "Week", "week"]], week ? "week" : "day", "calmode")}
  </div>
  <div class="pills noprint" style="margin-bottom:10px"><span class="muted" style="align-self:center">Show:</span>${staffList().map((s) => `<button class="pillbtn ${!U.hidden || !U.hidden[s.id] ? "on" : ""}" data-act="togglestaff" data-id="${s.id}">${esc(s.name)}</button>`).join("")}</div>
  <div class="cal" style="--hh:${HH}px" data-h0="${h0}">
    <div style="min-width:${56 + cols.length * (week ? 120 : 160)}px">
    <div class="cal-head" style="grid-template-columns:${tpl}"><div style="border:0"></div>${cols.map((c) => `<div class="${c.today ? "today" : ""}">${esc(c.label)}<small>${esc(c.sub)}</small></div>`).join("")}</div>
    <div class="cal-body" style="grid-template-columns:${tpl}"><div class="cal-times">${times.join("")}</div>${body}${showNow ? `<div class="nowline" style="top:${((nowMin - h0 * 60) / 60) * HH}px"></div>` : ""}</div>
    </div>
  </div>
  <div class="legend"><b class="ink">Block colour = patient status</b><span><span class="sw off"></span>Not working</span>${STATUSES.slice(0, 6).map(([k, l]) => `<span><span class="sw" style="background:${STATUS_COLOR[k]}"></span>${l}</span>`).join("")}</div>`;
}
ACT.calnav = (el) => { const U = UI.appt, d = +el.dataset.d; U.date = d === 0 ? todayKey() : addDays(U.date, d * (U.cal === "week" ? 7 : 1)); render(); };
ACT.calmode = (el) => { UI.appt.cal = el.dataset.v; render(); };
ACT.togglestaff = (el) => { const U = UI.appt; U.hidden = U.hidden || {}; U.hidden[el.dataset.id] = !U.hidden[el.dataset.id]; if (DB.staff.every((s) => U.hidden[s.id])) U.hidden = {}; render(); };
ACT.slot = (el) => apptForm({ date: el.dataset.date, time: el.dataset.time, staffId: el.dataset.staff });
ACT.openappt = (el) => openApptDrawer(el.dataset.id);

/* ---------- booking / editing ---------- */
ACT.bookfor = (el) => apptForm({ person: el.dataset.id });
function apptForm({ appt, person, date, time, staffId, resched }) {
  const a = appt || {};
  const p0 = a.clientId ? "c:" + a.clientId : a.leadId ? "l:" + a.leadId : person || "";
  const sd = a.start ? dateKey(a.start) : date || (UI.appt.date || todayKey()), st = a.start ? ist(a.start) : null;
  const stime = st ? String(st.h).padStart(2, "0") + ":" + String(st.mi).padStart(2, "0") : time || "10:00";
  const dur = a.start && a.end ? Math.round((new Date(a.end) - new Date(a.start)) / 60000) : 30;
  const procNames = DB.procedures.filter((p) => p.status !== "inactive").map((p) => p.name).sort();
  const m = openModal(`<h2>${resched ? "Reschedule appointment" : appt ? "Edit appointment" : "Book appointment"}</h2>${resched ? `<p class="sub" style="margin:0 0 4px">Now: ${fmtDate(appt.start)}, ${fmtTime(appt.start)}. Choose everything again below.</p>` : ""}<form id="af" novalidate>
    ${appt ? "" : `<div style="margin:12px 0 0">${seg("pmode", [["old", "Existing person", "user"], ["new", "New person (lead)", "plus"]], "old", "pmode")}</div>`}
    <div id="af-old">${pickerHtml("person", { leads: true, value: p0, label: "Client or lead" })}</div>
    <div id="af-new" class="hidden"><div class="grid3">${fld({ name: "nf", label: "First name", req: 1 })}${fld({ name: "nl", label: "Last name" })}${fld({ name: "np", label: "Phone", type: "tel", req: 1 })}</div></div>
    <div class="grid3">${fld({ name: "type", label: "Appointment type", value: a.type || "Consultation", options: ["Consultation", "Procedure", "Counselling"] })}${fld({ name: "for", label: (a.type === "Procedure" ? "Procedure" : "Concern") + " (appointment for)", value: a.for || "", attrs: 'list="' + (a.type === "Procedure" ? "dl-proc" : "dl-concern") + '" placeholder="' + (a.type === "Procedure" ? "Which procedure" : "What are they coming for") + '"', req: 1 })}${fld({ name: "staffId", label: "Doctor / therapist", value: a.staffId || staffId || (DB.staff[0] || {}).id, options: staffList().map((s) => [s.id, s.name + " (" + s.role + ")"]) })}</div>
    <div class="grid4">${fld({ name: "date", label: "Date", type: "date", value: sd, req: 1 })}${fld({ name: "time", label: "Start time", type: "time12", value: stime, req: 1 })}${fld({ name: "dur", label: "Length", value: dur, options: [15, 30, 45, 60, 90, 120, 180].map((n) => [n, n + " min"]) })}${fld({ name: "room", label: "Room", value: a.room || "", options: [["", "No room"], ...DB.rooms.map((r) => r.name)] })}</div>
    ${fld({ name: "status", label: "Status", value: resched ? "scheduled" : a.status || "scheduled", options: STATUSES })}
    ${fld({ name: "notes", label: "Notes", type: "textarea", value: a.notes })}
    <div class="actions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">${resched ? "Save new time" : "Save appointment"}</button></div></form>
    <datalist id="dl-proc">${procNames.map((n) => `<option value="${esc(n)}">`).join("")}</datalist><datalist id="dl-concern">${CONCERNS.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>`, "wide");
  const form = $("#af", m); let mode = "old";
  $$('[data-seg="pmode"] button', m).forEach((b) => (b.onclick = () => { mode = b.dataset.v; $$('[data-seg="pmode"] button', m).forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-selected", x === b); }); placeSeg($('[data-seg="pmode"]', m), true); $("#af-old", m).classList.toggle("hidden", mode !== "old"); $("#af-new", m).classList.toggle("hidden", mode !== "new"); }));
  const syncFor = () => { const proc = form.type.value === "Procedure", f = $('[data-f="for"]', form); $("label", f).textContent = (proc ? "Procedure" : "Concern") + " (appointment for)"; form.for.setAttribute("list", proc ? "dl-proc" : "dl-concern"); form.for.placeholder = proc ? "Which procedure" : "What are they coming for"; };
  form.type.addEventListener("change", syncFor);
  form.onsubmit = (e) => {
    e.preventDefault(); clearErrs(form); const d = readForm(form); let bad = false;
    let kind = "", pid = "";
    if (mode === "old") { if (!d.person) { setErr(form, "person", "Choose a person from the list"); bad = true; } else [kind, pid] = d.person.split(":"); }
    else { if (!d.nf) { setErr(form, "nf", "Required"); bad = true; } if (digits(d.np).length < 10) { setErr(form, "np", "10 digits"); bad = true; } }
    if (!d.for) { setErr(form, "for", form.type.value === "Procedure" ? "Choose or type the procedure" : "Say which concern they are coming for"); bad = true; }
    if (!d.date || !d.time) { setErr(form, "date", "Choose date and time"); bad = true; }
    if (bad) return;
    const start = fromIst(d.date, d.time), end = new Date(new Date(start).getTime() + num(d.dur) * 60000).toISOString();
    const clash = DB.appointments.find((x) => x.id !== a.id && x.staffId === d.staffId && !["cancelled", "no-show"].includes(x.status) && x.start < end && (x.end || x.start) > start);
    const away = unavailableWhy(d.staffId, start, end);
    const commit = () => {
      if (mode === "new") { const lead = { id: uid("l"), firstName: d.nf, lastName: d.nl, phone: d.np, email: "", interest: d.for, source: "", salesPerson: "", stage: "booked", notes: "", createdAt: new Date().toISOString(), from: "new" }; DB.leads.push(lead); kind = "l"; pid = lead.id; }
      const rec = appt || { id: uid("a") };
      if (resched && (rec.start !== start || rec.staffId !== d.staffId)) rec.moved = [...(rec.moved || []), { from: rec.start, doctor: rec.staffId, at: new Date().toISOString() }];
      Object.assign(rec, { clientId: kind === "c" ? pid : "", leadId: kind === "l" ? pid : "", start, end, for: d.for, type: d.type, staffId: d.staffId, status: d.status, room: d.room, notes: d.notes });
      if (!appt) DB.appointments.push(rec);
      if (rec.leadId) recomputeLeadStage(DB.leads.find((l) => l.id === rec.leadId));
      save(); closeModal(); toast(resched ? "Appointment rescheduled" : "Appointment saved"); render();
    };
    const warn = [clash ? `${staffName(d.staffId)} already has ${personName(clash)} at ${fmtTime(clash.start)}.` : "", away ? `${staffName(d.staffId)} is not available then (${away}).` : ""].filter(Boolean);
    if (warn.length) confirmBox(warn.join(" ") + " Book anyway?", commit, "Book anyway"); else commit();
  };
}

/* ---------- appointment side panel ---------- */
let drawerEl = null;
function closeDrawer() { if (drawerEl) { drawerEl.remove(); drawerEl = null; } }
ACT.closedrawer = () => closeDrawer();
function openApptDrawer(id) {
  const a = DB.appointments.find((x) => x.id === id); if (!a) return;
  closeDrawer();
  const p = personOf(a), isLead = !!a.leadId, nextIdx = FLOW.indexOf(a.status);
  drawerEl = document.createElement("div"); drawerEl.className = "drawer";
  drawerEl.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px"><div><h2>${esc(personName(a))}</h2><div class="sub">${esc(p ? p.phone : "")}${isLead ? ' · <span class="tag warn">Lead, not a client yet</span>' : ""}</div></div><button class="btn small" data-act="closedrawer">Close</button></div>
  <dl class="kv" style="margin:18px 0">
    <dt>Appointment for</dt><dd>${forHtml(a)}</dd><dt>Type</dt><dd><span class="tag" style="background:${TYPE_COLOR[a.type] || "var(--linen)"}">${esc(a.type)}</span></dd>
    <dt>When</dt><dd>${fmtDate(a.start)}, ${fmtTime(a.start)} – ${fmtTime(a.end)}${(a.moved || []).length ? `<br><small class="muted">Moved from ${fmtDate(a.moved[a.moved.length - 1].from)}, ${fmtTime(a.moved[a.moved.length - 1].from)}</small>` : ""}</dd><dt>Doctor</dt><dd>${esc(staffName(a.staffId))}</dd>${a.room ? `<dt>Room</dt><dd>${esc(a.room)}</dd>` : ""}${a.notes ? `<dt>Notes</dt><dd>${esc(a.notes)}</dd>` : ""}
  </dl>
  <h4>Status: ${stTag(a.status)}</h4>
  <div style="display:flex;flex-direction:column;gap:8px;margin:10px 0 16px">
    ${FLOW.map((s, i) => `<button class="btn ${s === a.status ? "primary" : ""}" data-act="setst" data-id="${a.id}" data-s="${s}" style="justify-content:flex-start"><span class="sw" style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${STATUS_COLOR[s]};border:2px solid #fff"></span>${STATUS_LABEL[s]}${i === nextIdx + 1 ? " (next step)" : ""}</button>`).join("")}
    <div style="display:flex;gap:8px"><button class="btn ${a.status === "no-show" ? "primary" : ""}" data-act="setst" data-id="${a.id}" data-s="no-show">No show</button><button class="btn danger" data-act="setst" data-id="${a.id}" data-s="cancelled">Cancel appointment</button></div>
  </div>
  ${isLead ? `<div class="warnbox">Checking this person in will ask you to create their client record.</div>` : ""}
  <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="resched" data-id="${a.id}">Reschedule</button><button class="btn" data-act="editappt" data-id="${a.id}">Edit</button>${!isLead ? `<a class="btn" href="#/client/${a.clientId}" data-act="closedrawer">Open client</a><button class="btn" data-act="newinvoice" data-id="${a.clientId}">New invoice</button>` : ""}<button class="btn danger" data-act="delappt" data-id="${a.id}">Delete</button></div>`;
  document.body.appendChild(drawerEl);
}
ACT.setst = (el) => setStatus(el.dataset.id, el.dataset.s, () => openApptDrawer(el.dataset.id));
ACT.resched = (el, ev) => { if (ev) ev.stopPropagation(); closeDrawer(); apptForm({ appt: DB.appointments.find((x) => x.id === el.dataset.id), resched: true }); };
ACT.editappt = (el) => { closeDrawer(); apptForm({ appt: DB.appointments.find((x) => x.id === el.dataset.id) }); };
ACT.delappt = (el) => confirmBox("Delete this appointment?", () => { const a = DB.appointments.find((x) => x.id === el.dataset.id); DB.appointments = DB.appointments.filter((x) => x.id !== el.dataset.id); if (a && a.leadId) recomputeLeadStage(getLead(a.leadId)); save(); closeDrawer(); render(); });
