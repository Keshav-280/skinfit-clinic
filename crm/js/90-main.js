"use strict";
/* ================= Today page, router, global search, backup, boot ================= */
/* what was billed on one day, by kind, with and without GST (the panel Cliniceo had on its main page) */
const DAY_KINDS = [["Product", "Products", "var(--indigo)"], ["Procedure", "Procedures", "var(--terra)"], ["Consultation", "Consultations", "var(--good)"], ["Other", "Other services", "var(--amber)"]];
function daySales(day) {
  const by = Object.fromEntries(DAY_KINDS.map(([k]) => [k, { incl: 0, excl: 0 }]));
  for (const l of revLines()) {
    if (l.dk !== day) continue;
    const to = by[l.kind] || by.Other; // packages and anything else count as other services
    to.incl += l.amount; to.excl += l.amount - l.tax;
  }
  return by;
}
function daySalesCard() {
  const day = UI.today.date || todayKey(), by = daySales(day);
  const column = (title, key, faded) => {
    const total = r2(DAY_KINDS.reduce((s, [k]) => s + by[k][key], 0));
    const row = (colour, label, value, strong) => `<div style="display:flex;align-items:center;gap:10px;padding:5px 0"><span style="width:16px;height:16px;border-radius:4px;flex:none;background:${colour};opacity:${faded ? 0.45 : 1}"></span><span style="flex:1">${label}</span><b class="${strong ? "ink" : ""}">${inr0(value)}</b></div>`;
    return `<div style="flex:1;min-width:220px"><b class="ink">${title}</b>${DAY_KINDS.map(([k, label, colour]) => row(colour, label, r2(by[k][key]))).join("")}<div style="border-top:1px solid var(--linen);margin-top:4px">${row("var(--navy)", "Total", total, true)}</div></div>`;
  };
  return `<div class="card"><h3><span class="grow">${day === todayKey() ? "Today's billing" : "Billing on " + fmtKey(day)}</span>${dpHtml("today.date", day, "Choose date", false)}</h3>
    <div style="display:flex;gap:28px;flex-wrap:wrap">${column("Amount including GST", "incl")}${column("Amount excluding GST", "excl", true)}</div></div>`;
}

function pageToday() {
  const t = todayKey(), I = ix();
  const todays = DB.appointments.filter((a) => dateKey(a.start) === t && a.status !== "cancelled").sort((a, b) => a.start.localeCompare(b.start));
  const paidToday = r2(DB.payments.filter((p) => p.status === "success" && dateKey(p.date) === t).reduce((s, p) => s + num(p.amount), 0));
  const inClinic = todays.filter((a) => ["check-in", "engaged"].includes(a.status)).length;
  // billed this month (invoice date, GST included): services = everything except product sales
  const m0 = monthStart(t); let monthSvc = 0, monthProd = 0;
  for (const l of revLines()) if (l.dk >= m0 && l.dk <= t.slice(0, 8) + "31") { if (l.kind === "Product") monthProd += l.amount; else monthSvc += l.amount; }
  const waiting = DB.leads.filter((l) => l.stage === "tocall" || l.stage === "contacted").sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  const stockLow = DB.stock.map((s) => ({ s, f: stockFlags(s) })).filter((r) => r.f.low || r.f.expired || r.f.near);
  const dues = liveInvoices().map((i) => ({ i, k: invCalc(i) })).filter((x) => x.k.due > 0.5).sort((a, b) => b.k.due - a.k.due);
  const nextBtn = (a) => { const n = FLOW[FLOW.indexOf(a.status) + 1]; return n && a.status !== "check-out" ? `<button class="btn small primary" data-act="setst" data-id="${a.id}" data-s="${n === "confirmed" && a.status === "scheduled" ? "check-in" : n}">${STATUS_LABEL[n === "confirmed" && a.status === "scheduled" ? "check-in" : n]}</button>` : ""; };
  return `
  <div class="pagehead"><h1>Today</h1><span class="sub">${DOW[keyDow(t)]}, ${fmtKey(t)}</span><span class="grow"></span><button class="btn primary" data-act="newappt">+ Book appointment</button></div>
  <div class="kpis"><div class="kpi blue"><b>${todays.length}</b><span>Appointments today</span></div><div class="kpi orange"><b>${inClinic}</b><span>In the clinic now</span></div><div class="kpi green"><b>${inr0(paidToday)}</b><span>Collected today</span></div><div class="kpi blue"><b>${inr0(monthSvc + monthProd)}</b><span>Revenue this month<br><small>Services ${inr0(monthSvc)} · Products ${inr0(monthProd)}</small></span></div></div>
  ${daySalesCard()}
  <div class="card"><h3><span class="grow">Today's appointments</span><a class="btn small" href="#/appointments">Open calendar</a></h3>
  ${todays.length ? `<table class="t plain"><thead><tr><th>Time</th><th>Client</th><th>Appointment for</th><th>Doctor</th><th>Type</th><th>Status</th><th></th></tr></thead><tbody>${todays.map((a) => `<tr class="row" data-act="openappt" data-id="${a.id}"><td class="nowrap">${fmtTime(a.start)}</td><td><b class="ink">${esc(personName(a))}</b>${a.leadId ? ' <span class="tag warn">lead</span>' : ""}</td><td class="wrap">${forHtml(a)}</td><td>${esc(staffName(a.staffId))}</td><td><span class="tag" style="background:${TYPE_COLOR[a.type] || "var(--linen)"}">${esc(a.type)}</span></td><td>${statusSelect(a)}</td><td class="right nowrap"><button class="btn small" data-act="resched" data-id="${a.id}">Reschedule</button> ${nextBtn(a)}</td></tr>`).join("")}</tbody></table>` : '<div class="empty"><b>No appointments today</b></div>'}</div>
  <div class="cols2">
    <div class="card"><h3><span class="grow">Leads to follow up</span><a class="btn small" href="#/leads">All leads</a></h3>${waiting.slice(0, 6).map((l) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-bottom:1px solid var(--line)"><span><b class="ink">${esc(clientName(l))}</b> <span class="muted">${esc(l.interest || "")}</span><br><small class="muted">${esc(l.phone)}</small></span><button class="btn small" data-act="bookfor" data-id="l:${l.id}">Book</button></div>`).join("") || '<div class="empty">No leads waiting</div>'}</div>
    <div class="card"><h3><span class="grow">Pending payments</span><a class="btn small" href="#/billing">Billing</a></h3>${dues.slice(0, 6).map(({ i, k }) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-bottom:1px solid var(--line);cursor:pointer" data-go="#/invoice/${i.id}"><span><b class="ink">${esc(clientName(getClient(i.clientId)))}</b><br><small class="muted">${esc(i.no)} · ${fmtDate(i.date)}</small></span><b style="color:var(--red)">${inr0(k.due)}</b></div>`).join("") || '<div class="empty">Nothing pending</div>'}</div>
    <div class="card"><h3><span class="grow">Stock alerts</span><button class="btn small" data-act="gopharm">Pharmacy</button></h3>${stockLow.slice(0, 7).map(({ s, f }) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:7px 0;border-bottom:1px solid var(--line)"><span class="ink">${esc(s.name)}</span><span>${f.expired ? '<span class="tag bad">expired</span> ' : ""}${f.near ? '<span class="tag warn">near expiry</span> ' : ""}${f.low ? `<span class="tag bad">${f.qty} left</span>` : ""}</span></div>`).join("") || '<div class="empty">Stock looks fine</div>'}</div>
  </div>`;
}
ACT.gopharm = () => { UI.pharm.tab = "stock"; location.hash = "#/pharmacy"; };

/* ---------- shell ---------- */
const NAVS = [
  ["today", "Today", '<path d="M3 11l9-8 9 8v10H3z"/>'],
  ["appointments", "Appointments", '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'],
  ["employees", "Employees", '<circle cx="12" cy="8" r="3.5"/><path d="M4.5 21c0-4.2 3.4-6.5 7.5-6.5s7.5 2.3 7.5 6.5"/>'],
  ["clients", "Clients", '<circle cx="9" cy="8" r="3.5"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><circle cx="17" cy="9" r="2.5"/>'],
  ["leads", "Leads", '<path d="M3 4h18l-7 9v6l-4 2v-8z"/>'],
  ["whatsapp", "WhatsApp", '<path d="M4 20l1.5-4A8 8 0 1 1 8 18.5z"/>'],
  ["billing", "Billing", '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'],
  ["revenue", "Revenue", '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>'],
  ["packages", "Packages", '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'],
  ["catalogue", "Catalogue", '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>'],
  ["pharmacy", "Pharmacy", '<rect x="3" y="9" width="18" height="7" rx="3.5" transform="rotate(-35 12 12)"/><path d="M9.5 7.5l5 9"/>'],
];
const PAGES = { today: pageToday, appointments: pageAppointments, employees: pageEmployees, employee: pageEmployee, clients: pageClients, client: pageClient, leads: pageLeads, whatsapp: pageChats, billing: pageBilling, invoice: pageInvoice, revenue: pageRevenue, packages: pagePackages, catalogue: pageCatalogue, pharmacy: pagePharmacy };
const NAV_OF = { client: "clients", invoice: "billing", employee: "employees" };
function buildShell() {
  document.body.innerHTML = `<div class="shell"><header class="topbar"><a class="brand" href="#/today" aria-label="SkinFit Wellness, home"><img src="/branding/skinfit-wellness-logo.svg" alt="SkinFit Wellness"></a>
  <div class="assist" id="assist"><div class="assist-card"><div class="assist-bar">${ICON.search.replace("<svg", '<svg class="s"')}<input id="gs" placeholder="Search, ask or tell me what to do: “How many procedures has Priya taken?”" autocomplete="off" aria-label="Search or ask a question"><button type="button" class="assist-mic" id="gs-mic" aria-label="Ask by voice" title="Ask by voice (Hindi, Hinglish or English)">${MIC}</button></div><div class="assist-panel" id="gres" aria-live="polite"></div></div></div>
  <span class="chip"><small>Kaiceo</small><b>${esc(DB.clinic.name)}-${esc(DB.clinic.branch)}</b></span></header>
  <nav class="nav" id="nav"></nav><main class="main" id="app"></main></div>`;
  $("#app").addEventListener("scroll", () => requestAnimationFrame(jumpSpy), { passive: true });
  assistInit();
}
/* The menu is built once. The white pill is its own element that slides to the active item:
   the edge that leads (bottom when moving down, top when moving up) goes first and the other edge
   follows a moment later, so the pill stretches and then settles. */
function renderNav(cur) {
  const on = NAV_OF[cur] || cur, t = todayKey(), nav = $("#nav");
  const badge = { today: DB.appointments.filter((a) => dateKey(a.start) === t && a.status !== "cancelled").length, leads: DB.leads.filter((l) => l.stage === "tocall").length, whatsapp: WA.unread || 0 };
  if (!nav.dataset.built) {
    nav.dataset.built = "1";
    nav.innerHTML = `<span class="nav-ind" id="navind" aria-hidden="true"></span>` + NAVS.map(([k, l, ic]) => `<a href="#/${k}" data-nav="${k}"><svg viewBox="0 0 24 24">${ic}</svg>${l}<span class="badge"></span></a>`).join("") +
      `<div class="foot"><span id="savenote">Live · shared with the clinic</span><button data-act="backup">Download a backup</button><button data-act="fillgaps">Add missing data from a file</button><input type="file" id="fillgaps-file" accept=".json,application/json" hidden></div>`;
    new ResizeObserver(() => moveNavPill(true)).observe(nav); // the menu height settles after the first paint and on resize: re-place the pill without animating
  }
  $$("a[data-nav]", nav).forEach((a) => { const k = a.dataset.nav, bd = $(".badge", a); a.classList.toggle("on", k === on); bd.textContent = badge[k] || ""; bd.hidden = !badge[k]; });
  moveNavPill(false);
}
let pillTop = null;
function moveNavPill(instant) {
  const nav = $("#nav"), ind = $("#navind"), cur = $("a.on", nav); if (!ind || !cur) return;
  const top = cur.offsetTop, bottom = nav.clientHeight - (top + cur.offsetHeight);
  const ease = "cubic-bezier(.45,0,.2,1)", lead = ".3s " + ease, follow = ".42s " + ease + " .1s";
  if (instant || pillTop === null || matchMedia("(prefers-reduced-motion: reduce)").matches) { ind.style.transition = "none"; }
  else if (top > pillTop) ind.style.transition = `bottom ${lead}, top ${follow}`; // moving down: the bottom edge leads
  else if (top < pillTop) ind.style.transition = `top ${lead}, bottom ${follow}`; // moving up: the top edge leads
  ind.style.top = top + "px"; ind.style.bottom = bottom + "px"; pillTop = top;
}
function render() {
  if (!DB) return;
  const parts = (location.hash.replace(/^#\/?/, "") || "today").split("/"), page = PAGES[parts[0]] ? parts[0] : "today", id = parts[1];
  const app = $("#app"), cal = $(".cal"), keep = app.dataset.page === page + (id || "") ? { s: app.scrollTop, c: cal ? cal.scrollTop : null } : null;
  const act = document.activeElement, focusKey = act && act.dataset && act.dataset.ui, caret = act && act.selectionStart;
  app.innerHTML = PAGES[page](id); app.dataset.page = page + (id || "");
  placeSegs(true);
  renderNav(page); document.title = (NAVS.find((n) => n[0] === (NAV_OF[page] || page)) || [0, "SkinFit"])[1] + " · Kaiceo";
  const c2 = $(".cal"); if (c2) c2.scrollTop = keep && keep.c !== null ? keep.c : Math.max(0, ((ist(new Date().toISOString()).min - (+c2.dataset.h0) * 60) / 60 - 1.5) * HH);
  if (keep) app.scrollTop = keep.s; else app.scrollTop = 0;
  if (focusKey) { const n = $(`[data-ui="${focusKey}"]`); if (n && n.type !== "checkbox" && n.type !== "date") { n.focus(); try { n.setSelectionRange(caret, caret); } catch (e) {} } }
}
window.addEventListener("hashchange", () => { closeDrawer(); render(); });

/* generic: any element with data-ui="area.key" writes straight into UI state */
/* writes one screen setting (area.key) and redraws; used by dropdowns, text boxes and the date picker */
function applyUi(path, v) {
  const [a, b] = path.split("."), U = UI[a]; if (!U) return;
  if (a === "rev") {
    if (b === "from" && !v) v = "2000-01-01"; if (b === "to" && !v) v = "2100-01-01";
    U[b] = v; if (b === "preset" && v !== "custom") Object.assign(U, revPreset(v)); if (b === "from" || b === "to") U.preset = "custom"; if (b === "kind") U.item = "";
  } else U[b] = v;
  if ("page" in U) U.page = 0;
  render();
}
function uiInput(e) {
  const t = e.target.closest("[data-ui]"); if (!t) return;
  const isText = ["text", "search"].includes(t.type);
  if (e.type === "input" && !isText) return; // dropdowns and checkboxes react on change
  if (e.type === "change" && isText) return; // text boxes react while typing
  applyUi(t.dataset.ui, t.type === "checkbox" ? t.checked : t.value);
}
document.addEventListener("input", uiInput); document.addEventListener("change", uiInput);

/* clicks: data-go (navigate) and data-act (actions) */
document.addEventListener("click", (e) => {
  const actEl = e.target.closest("[data-act]");
  const goEl = e.target.closest("[data-go]");
  const inField = e.target.closest("select,input,textarea,label");
  if (actEl && ACT[actEl.dataset.act]) {
    if (inField && !actEl.matches("select,input,textarea,label,button")) return; // clicking a dropdown inside a clickable row
    if (actEl.tagName === "A" && actEl.getAttribute("href") === "#") e.preventDefault();
    ACT[actEl.dataset.act](actEl, e); return;
  }
  if (goEl && !inField) location.hash = goEl.dataset.go;
});

/* ---------- backup (a copy of everything, for safekeeping) ---------- */
ACT.backup = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(DB)], { type: "application/json" })); a.download = "skinfit-crm-backup-" + todayKey() + ".json"; a.click(); toast("Backup downloaded"); };

(async function boot() {
  try { await loadDB(); }
  catch (e) {
    const login = e instanceof AuthError;
    document.body.innerHTML = `<div style="max-width:520px;margin:80px auto;padding:0 16px"><div class="card"><h2>${login ? "Please log in" : "Could not open Kaiceo"}</h2><p>${login ? "This page is for clinic staff." : esc(e.message)}</p>${login ? '<a class="btn primary" href="/clinic/login?next=/clinic/crm">Log in</a>' : '<button class="btn primary" onclick="location.reload()">Try again</button>'}</div></div>`;
    return;
  }
  if (!DB.imported) return importScreen();
  buildShell(); render();
})();

/* ---------- add what is missing from a newer clinic data file (never overwrites anything already here) ---------- */
ACT.fillgaps = () => $("#fillgaps-file").click();
document.addEventListener("change", async (e) => {
  if (e.target.id !== "fillgaps-file") return;
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!Array.isArray(d.clients) || !Array.isArray(d.appointments) || !Array.isArray(d.invoices)) throw new Error("This is not a clinic data file.");
    const n = { added: 0, linked: 0, converted: 0 };
    for (const c of ["clients", "leads", "appointments", "invoices", "payments", "visits"]) {
      const have = new Set(DB[c].map((x) => x.id));
      for (const r of d[c] || []) if (r && r.id && !have.has(r.id)) { DB[c].push(clone(r)); n.added++; }
    }
    const ap = new Map(DB.appointments.map((a) => [a.id, a]));
    for (const r of d.appointments || []) { const a = ap.get(r.id); if (a && !a.clientId && !a.leadId && (r.clientId || r.leadId)) { a.clientId = r.clientId || ""; a.leadId = r.leadId || ""; n.linked++; } }
    const fileClients = new Set((d.clients || []).map((c) => c.id));
    for (const l of DB.leads) if (l.stage !== "came" && fileClients.has(l.id) && DB.clients.some((c) => c.id === l.id)) { l.stage = "came"; l.clientId = l.id; l.cameOn = l.cameOn || new Date().toISOString(); n.converted++; }
    for (const l of DB.leads) if (l.stage === "contacted") recomputeLeadStage(l);
    save(); render();
    toast(n.added || n.linked || n.converted ? `Added ${n.added} new records, linked ${n.linked} appointments to their people, ${n.converted} lead(s) now clients.` : "Nothing was missing. Everything in that file is already here.");
  } catch (er) { toast(er.message || "Could not read that file.", true); }
});
