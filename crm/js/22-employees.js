"use strict";
/* ================= employees: working hours, time off and how each person is doing =================
   Each staff record carries:
     hours  { 0..6: { on, from: "HH:MM", to: "HH:MM" } }   0 = Sunday. Missing = not set: available all day.
     leaves [ { id, from: "YYYY-MM-DD", to: "YYYY-MM-DD", reason } ]
   The appointment calendar greys out whatever is outside these. */

/* The order people are shown in (calendar, lists, pickers). Anyone not named here goes last, A to Z. */
const STAFF_ORDER = ["ruby", "mili", "chandan", "rajia", "kokila"];
function staffList() {
  const rank = (s) => { const i = STAFF_ORDER.findIndex((k) => String(s.name).toLowerCase().includes(k)); return i < 0 ? STAFF_ORDER.length : i; };
  return DB.staff.slice().sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
const teamNames = (c) => (c.team || []).map(staffName).filter(Boolean);
const teamTags = (c) => teamNames(c).map((n) => `<span class="tag info">${esc(n)}</span>`).join(" ");

const toMin = (t) => { const [h, m] = String(t || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const t12 = (min) => { const h = Math.floor(min / 60), m = min % 60; return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 || h === 24 ? "AM" : "PM"}`; };
const DAYS_MON_FIRST = [1, 2, 3, 4, 5, 6, 0];
const DOW_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/* When one person works on one date (minutes since midnight). A holiday beats the weekly hours. */
function dayHours(s, key) {
  if (!s) return { set: false, off: false, from: 0, to: 1440, why: "" };
  const leave = (s.leaves || []).find((l) => key >= l.from && key <= (l.to || l.from));
  if (leave) return { set: true, off: true, from: 0, to: 0, why: leave.reason ? "Holiday: " + leave.reason : "Holiday" };
  if (!s.hours) return { set: false, off: false, from: 0, to: 1440, why: "" };
  const h = s.hours[keyDow(key)];
  if (!h || !h.on) return { set: true, off: true, from: 0, to: 0, why: "Weekly off" };
  return { set: true, off: false, from: toMin(h.from), to: toMin(h.to), why: "" };
}
/* Is the half hour starting at `min` outside this person's working time? */
function slotOff(s, key, min) { const d = dayHours(s, key); return d.off || min + 30 <= d.from || min >= d.to; }
/* Why a booking from start to end (ISO times) does not fit their working time, or "" when it does. */
function unavailableWhy(staffId, startIso, endIso) {
  const s = ix().staff.get(staffId), a = ist(startIso), b = ist(endIso || startIso); if (!s || !a || !b) return "";
  const d = dayHours(s, a.key);
  if (d.off) return d.why.toLowerCase();
  if (a.min < d.from || (b.key === a.key && b.min > d.to)) return `working ${t12(d.from)} to ${t12(d.to)} that day`;
  return "";
}

/* ---------- numbers for one person over a period ---------- */
const empState = () => (UI.emp = UI.emp || { preset: "month" });
const empRange = () => revPreset(empState().preset);
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 864e5) + 1;
function empStats(s, from, to) {
  const today = todayKey();
  const all = DB.appointments.filter((a) => a.staffId === s.id);
  const ap = all.filter((a) => { const k = dateKey(a.start); return k >= from && k <= to; });
  const live = ap.filter((a) => !["cancelled", "no-show"].includes(a.status));
  const mins = (a) => Math.max(0, (new Date(a.end || a.start) - new Date(a.start)) / 60000) || 30;
  const seen = ["check-in", "engaged", "check-out"];
  const done = ap.filter((a) => a.status === "check-out").length, noShow = ap.filter((a) => a.status === "no-show").length;
  const byDow = [0, 0, 0, 0, 0, 0, 0], byFor = {}, byType = {};
  for (const a of live) { byDow[keyDow(dateKey(a.start))]++; const f = a.for || "Not recorded"; byFor[f] = (byFor[f] || 0) + 1; byType[a.type || "Other"] = (byType[a.type || "Other"] || 0) + 1; }
  const sales = liveInvoices().filter((i) => i.salesPerson === s.name && dateKey(i.date) >= from && dateKey(i.date) <= to);
  // Utilisation: booked time against working time, only for days up to today and only when hours are set.
  let util = null, availMin = 0, bookedMin = 0;
  if (s.hours) {
    const first = all.map((a) => dateKey(a.start)).sort()[0] || today, a0 = from > first ? from : first, a1 = to < today ? to : today;
    if (a0 <= a1 && daysBetween(a0, a1) <= 4000) {
      for (let d = a0; d <= a1; d = addDays(d, 1)) { const h = dayHours(s, d); if (!h.off) availMin += h.to - h.from; }
      bookedMin = live.filter((a) => dateKey(a.start) <= today).reduce((t, a) => t + mins(a), 0);
      util = availMin ? Math.min(100, Math.round((bookedMin / availMin) * 100)) : null;
    }
  }
  let holidayDays = 0;
  for (const l of s.leaves || []) { const a0 = l.from > from ? l.from : from, a1 = (l.to || l.from) < to ? l.to || l.from : to; if (a0 <= a1) holidayDays += daysBetween(a0, a1); }
  return {
    total: ap.length, live: live.length, done, noShow, cancelled: ap.filter((a) => a.status === "cancelled").length,
    noShowRate: done + noShow ? Math.round((noShow / (done + noShow)) * 100) : null,
    clients: new Set(ap.filter((a) => seen.includes(a.status) && a.clientId).map((a) => a.clientId)).size,
    bookedHours: r2(live.reduce((t, a) => t + mins(a), 0) / 60), util, availHours: r2(availMin / 60),
    byDow, byFor, byType, billed: r2(sales.reduce((t, i) => t + invCalc(i).total, 0)), invoices: sales.length, holidayDays,
    leads: DB.leads.filter((l) => l.salesPerson === s.name).length,
    upcoming: all.filter((a) => a.start > new Date().toISOString() && !["cancelled", "no-show"].includes(a.status)).sort((a, b) => a.start.localeCompare(b.start)),
  };
}
const empToday = (s) => { const d = dayHours(s, todayKey()); return d.off ? `<span class="tag bad">${esc(d.why)}</span>` : d.set ? `<span class="tag good">${t12(d.from)} – ${t12(d.to)}</span>` : '<span class="tag">Hours not set</span>'; };
const PERIODS = [["week", "This week"], ["month", "This month"], ["last", "Last month"], ["3m", "Last 3 months"], ["year", "This financial year"], ["all", "All time"]];
const periodSel = () => `<div class="field" style="margin:0;min-width:190px"><select data-ui="emp.preset" aria-label="Period">${PERIODS.map(([k, l]) => `<option value="${k}" ${empState().preset === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>`;
const hbars = (rows, fmt = (v) => v) => { const mx = Math.max(1, ...rows.map((r) => r[1])); return rows.map(([l, v]) => `<div class="hbar"><span title="${esc(l)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l)}</span><i style="width:${((v / mx) * 100).toFixed(1)}%"></i><span>${fmt(v)}</span></div>`).join("") || '<div class="muted">Nothing in this period.</div>'; };

/* ---------- list of employees ---------- */
function pageEmployees() {
  const { from, to } = empRange();
  const rows = staffList().map((s) => ({ s, k: empStats(s, from, to) }));
  return `
  <div class="pagehead"><h1>Employees</h1><span class="sub">Working hours, time off and how each person is doing.</span><span class="grow"></span>${periodSel()}<button class="btn primary" data-act="newemp">+ Add employee</button></div>
  ${rows.length ? `<div class="tw"><table class="t"><thead><tr><th>Employee</th><th>Today</th><th class="num">Appointments</th><th class="num">Completed</th><th class="num">No-shows</th><th class="num">Booked hours</th><th class="num">Time used</th><th class="num">Billed as sales person</th></tr></thead><tbody>
  ${rows.map(({ s, k }) => `<tr class="row" data-go="#/employee/${s.id}"><td><b class="ink">${esc(s.name)}</b><br><small class="muted">${esc(s.role || "")}</small></td><td>${empToday(s)}</td><td class="num">${k.total}</td><td class="num">${k.done}</td><td class="num">${k.noShow}</td><td class="num">${k.bookedHours}</td><td class="num">${k.util == null ? '<span class="muted">-</span>' : k.util + "%"}</td><td class="num">${k.billed ? inr0(k.billed) : '<span class="muted">-</span>'}</td></tr>`).join("")}
  </tbody></table></div>` : '<div class="empty"><b>No employees yet</b>Add the first one.</div>'}
  <p class="muted" style="margin-top:12px">"Time used" is booked time against working time, for days up to today. It shows once working hours are set.</p>`;
}

/* ---------- one employee ---------- */
function pageEmployee(id) {
  const s = ix().staff.get(id);
  if (!s) return `<div class="empty"><b>Employee not found</b><a href="#/employees">Back to employees</a></div>`;
  const { from, to } = empRange(), k = empStats(s, from, to), today = todayKey();
  const months = []; { const d = new Date(monthStart(today) + "T00:00:00Z"); for (let n = 5; n >= 0; n--) { const x = new Date(d); x.setUTCMonth(x.getUTCMonth() - n); months.push(x.toISOString().slice(0, 7)); } }
  const perMonth = months.map((m) => [MON[+m.slice(5) - 1] + " " + m.slice(2, 4), DB.appointments.filter((a) => a.staffId === s.id && !["cancelled", "no-show"].includes(a.status) && dateKey(a.start).slice(0, 7) === m).length]);
  const leaves = (s.leaves || []).slice().sort((a, b) => b.from.localeCompare(a.from));
  const hrs = s.hours || {};
  const hrow = (d) => { const h = hrs[d] || { on: true, from: "10:00", to: "19:00" }; return `<tr data-day="${d}"><td><b class="ink">${DOW_LONG[d]}</b></td><td><label class="chk"><input type="checkbox" data-hon ${h.on ? "checked" : ""}> Works</label></td><td>${t12Html("", h.from, "data-hfrom" + (h.on ? "" : " disabled"))}</td><td>${t12Html("", h.to, "data-hto" + (h.on ? "" : " disabled"))}</td></tr>`; };
  return `
  <div class="pagehead"><a class="btn small" href="#/employees">&lsaquo; Employees</a><h1>${esc(s.name)}</h1><span class="sub">${esc([s.role, s.phone, s.email].filter(Boolean).join(" · "))}</span><span class="grow"></span>${periodSel()}<button class="btn" data-act="editemp" data-id="${s.id}">Edit details</button></div>
  <div class="card" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b class="ink">Today</b>${empToday(s)}${k.upcoming[0] ? `<span class="muted">Next appointment ${fmtDate(k.upcoming[0].start)}, ${fmtTime(k.upcoming[0].start)}</span>` : ""}</div>
  <div class="kpis">
    <div class="kpi blue"><b>${k.total}</b><span>Appointments booked</span></div>
    <div class="kpi green"><b>${k.done}</b><span>Completed visits</span></div>
    <div class="kpi ${k.noShowRate > 15 ? "red" : "orange"}"><b>${k.noShowRate == null ? "-" : k.noShowRate + "%"}</b><span>No-shows (${k.noShow} of ${k.done + k.noShow})</span></div>
    <div class="kpi"><b>${k.clients}</b><span>Different clients seen</span></div>
    <div class="kpi orange"><b>${k.bookedHours} h</b><span>Booked time</span></div>
    <div class="kpi"><b>${k.util == null ? "-" : k.util + "%"}</b><span>${k.util == null ? "Time used (set working hours)" : "Of " + k.availHours + " working hours used"}</span></div>
    <div class="kpi"><b>${k.holidayDays}</b><span>Holiday days in this period</span></div>
    ${k.invoices ? `<div class="kpi green"><b>${inr0(k.billed)}</b><span>Billed as sales person (${k.invoices} invoices)</span></div>` : ""}
  </div>
  <div class="cols2">
    <div class="card"><h3><span class="grow">Working hours</span><button class="btn small" data-act="hrscopy">Same hours every working day</button></h3>
      ${s.hours ? "" : '<div class="warnbox" style="margin-bottom:10px">Working hours are not set yet, so the calendar shows this person as free all day. These are starting values: switch off the weekly off day, change the times and save.</div>'}
      <form id="hrs" data-id="${s.id}"><table class="t plain"><thead><tr><th>Day</th><th></th><th>From</th><th>Until</th></tr></thead><tbody>${DAYS_MON_FIRST.map(hrow).join("")}</tbody></table>
      <div class="actions" style="margin-top:12px"><button class="btn primary" type="submit">Save working hours</button></div></form></div>
    <div class="card"><h3><span class="grow">Holidays and time off</span><button class="btn small primary" data-act="newleave" data-id="${s.id}">+ Add holiday</button></h3>
      ${leaves.length ? `<table class="t plain"><thead><tr><th>Dates</th><th>Reason</th><th></th></tr></thead><tbody>${leaves.map((l) => `<tr><td class="nowrap">${fmtKey(l.from)}${l.to && l.to !== l.from ? " – " + fmtKey(l.to) : ""}${l.to && l.to !== l.from ? `<br><small class="muted">${daysBetween(l.from, l.to)} days</small>` : ""}</td><td class="wrap">${l.reason ? esc(l.reason) : '<span class="muted">-</span>'}</td><td class="right"><button class="btn small danger" data-act="delleave" data-id="${s.id}" data-l="${l.id}">Remove</button></td></tr>`).join("")}</tbody></table>` : '<div class="muted">No holidays added.</div>'}
      <p class="muted" style="margin:12px 0 0">Add a holiday for each date they will be away. The weekly off day is set in the working hours.</p></div>
  </div>
  <div class="cols2">
    <div class="card"><h3>Busiest days of the week</h3>${hbars(DAYS_MON_FIRST.map((d) => [DOW_LONG[d], k.byDow[d]]))}</div>
    <div class="card"><h3>Appointments, last 6 months</h3>${hbars(perMonth)}</div>
  </div>
  <div class="cols2">
    <div class="card"><h3>What they do most</h3>${hbars(Object.entries(k.byFor).sort((a, b) => b[1] - a[1]).slice(0, 8))}</div>
    <div class="card"><h3>By type</h3>${hbars(Object.entries(k.byType).sort((a, b) => b[1] - a[1]))}<p class="muted" style="margin:12px 0 0">${k.cancelled} cancelled in this period${k.leads ? ` · ${k.leads} leads recorded under this sales person` : ""}.</p></div>
  </div>
  <div class="card"><h3>Coming up (${k.upcoming.length})</h3>${k.upcoming.length ? `<table class="t plain"><thead><tr><th>When</th><th>Client</th><th>For</th><th>Status</th></tr></thead><tbody>${k.upcoming.slice(0, 10).map((a) => `<tr class="row" data-act="openappt" data-id="${a.id}"><td class="nowrap">${fmtDate(a.start)}, ${fmtTime(a.start)}</td><td>${esc(personName(a))}</td><td class="wrap">${forHtml(a)}</td><td>${stTag(a.status)}</td></tr>`).join("")}</tbody></table>` : '<div class="muted">No upcoming appointments.</div>'}</div>`;
}

/* ---------- working hours form ---------- */
document.addEventListener("change", (e) => {
  const on = e.target.closest("[data-hon]"); if (!on) return;
  t12Disable(on.closest("tr"), !on.checked);
});
ACT.hrscopy = () => {
  const rows = $$("#hrs tr[data-day]"), src = rows.find((r) => $("[data-hon]", r).checked); if (!src) return;
  const f = $("[data-hfrom]", src).value, t = $("[data-hto]", src).value;
  rows.forEach((r) => { if ($("[data-hon]", r).checked) { t12Set($("[data-hfrom]", r), f); t12Set($("[data-hto]", r), t); } });
  toast("Copied. Press Save working hours.");
};
document.addEventListener("submit", (e) => {
  const form = e.target.closest("#hrs"); if (!form) return;
  e.preventDefault();
  const s = ix().staff.get(form.dataset.id); if (!s) return;
  const hours = {};
  for (const r of $$("tr[data-day]", form)) {
    const on = $("[data-hon]", r).checked, from = $("[data-hfrom]", r).value, to = $("[data-hto]", r).value;
    if (on && (!from || !to || toMin(to) <= toMin(from))) return toast(`${DOW_LONG[+r.dataset.day]}: the end time must be after the start time.`, true);
    hours[r.dataset.day] = { on, from: from || "10:00", to: to || "19:00" };
  }
  s.hours = hours; save(); toast("Working hours saved"); render();
});

/* ---------- holidays ---------- */
ACT.newleave = (el) => {
  const s = ix().staff.get(el.dataset.id); if (!s) return;
  const m = openModal(`<h2>Add holiday for ${esc(s.name)}</h2><form id="lv" novalidate>
    <div class="grid2">${fld({ name: "from", label: "First day off", type: "date", value: todayKey(), req: 1 })}${fld({ name: "to", label: "Last day off (leave the same for one day)", type: "date", value: todayKey(), req: 1 })}</div>
    ${fld({ name: "reason", label: "Reason (optional)", value: "", attrs: 'placeholder="For example, family function"' })}
    <div class="actions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Add holiday</button></div></form>`, "narrow");
  const f = $("#lv", m);
  f.from.addEventListener("change", () => { if (f.to.value < f.from.value) f.to.value = f.from.value; });
  f.onsubmit = (ev) => {
    ev.preventDefault(); clearErrs(f); const d = readForm(f);
    if (!d.from) return setErr(f, "from", "Choose a date");
    if (!d.to || d.to < d.from) return setErr(f, "to", "Cannot be before the first day");
    const clash = DB.appointments.filter((a) => a.staffId === s.id && !["cancelled", "no-show", "check-out"].includes(a.status) && dateKey(a.start) >= d.from && dateKey(a.start) <= d.to).length;
    const add = () => { s.leaves = [...(s.leaves || []), { id: uid("lv"), from: d.from, to: d.to, reason: d.reason }]; save(); closeModal(); toast("Holiday added"); render(); };
    if (clash) confirmBox(`${s.name} has ${clash} appointment${clash > 1 ? "s" : ""} on those days that will need moving. Add the holiday anyway?`, add, "Add holiday"); else add();
  };
};
ACT.delleave = (el) => confirmBox("Remove this holiday?", () => { const s = ix().staff.get(el.dataset.id); if (!s) return; s.leaves = (s.leaves || []).filter((l) => l.id !== el.dataset.l); save(); render(); });

/* ---------- add and edit an employee ---------- */
ACT.newemp = () => empForm({});
ACT.editemp = (el) => empForm({ s: ix().staff.get(el.dataset.id) });
function empForm({ s }) {
  const v = s || {};
  const m = openModal(`<h2>${s ? "Edit employee" : "Add employee"}</h2><form id="ef" novalidate>
    ${fld({ name: "name", label: "Name", value: v.name, req: 1 })}
    <div class="grid3">${fld({ name: "role", label: "Role", value: v.role || "Therapist", options: [...new Set(["Doctor", "Therapist", "Therapist and sales", "Sales", "Receptionist", "Counsellor", "Other", v.role].filter(Boolean))] })}${fld({ name: "phone", label: "Phone", type: "tel", value: v.phone })}${fld({ name: "email", label: "Email", type: "email", value: v.email })}</div>
    <div class="actions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`, "narrow");
  const f = $("#ef", m);
  f.onsubmit = (e) => {
    e.preventDefault(); clearErrs(f); const d = readForm(f);
    if (!d.name) return setErr(f, "name", "Enter a name");
    if (DB.staff.some((x) => x.id !== v.id && x.name.toLowerCase() === d.name.toLowerCase())) return setErr(f, "name", "Someone with this name is already listed");
    if (s) { if (s.name !== d.name) for (const i of DB.invoices) if (i.salesPerson === s.name) i.salesPerson = d.name; for (const l of DB.leads) if (l.salesPerson === s.name) l.salesPerson = d.name; Object.assign(s, { name: d.name, role: d.role, phone: d.phone, email: d.email }); }
    else DB.staff.push({ id: uid("s"), name: d.name, role: d.role, phone: d.phone, email: d.email });
    save(); closeModal(); toast("Saved"); render();
  };
}
