"use strict";
/* ================= leads: To call -> Contacted -> Booked appointment -> Came to clinic ================= */
const LEAD_PAGE = 40;
const STAGES = [["tocall", "To call", "New enquiries nobody has spoken to yet."], ["contacted", "Contacted", "Spoke to them or got an enquiry. No appointment yet."], ["booked", "Booked appointment", "Has an appointment. Not a client until they come."], ["came", "Came to clinic", "Visited. These are now clients."]];
function pageLeads() {
  const U = UI.leads, q = U.q.toLowerCase(), qd = digits(U.q);
  const all = DB.leads;
  const vis = all.filter((l) => (U.lost ? true : l.stage !== "lost") && (!U.source || (l.source || "Not recorded") === U.source) && (!q || clientName(l).toLowerCase().includes(q) || (qd.length > 2 && digits(l.phone).includes(qd)) || String(l.interest || "").toLowerCase().includes(q)));
  const by = (st) => vis.filter((l) => l.stage === st);
  const cnt = (st) => all.filter((l) => l.stage === st).length;
  const total = all.filter((l) => l.stage !== "lost").length, came = cnt("came"), booked = cnt("booked");
  const alertsAsk = "Notification" in window && Notification.permission === "default" ? '<button class="btn" data-act="waalerts">Turn on alerts</button>' : "";
  const shown = (k) => U.shown && U.shown[k] || LEAD_PAGE;
  const sources = [...new Set(all.map((l) => l.source || "Not recorded"))].sort();
  const nextAppt = (l) => (ix().apptByLead.get(l.id) || []).filter((a) => a.status !== "cancelled").sort((a, b) => b.start.localeCompare(a.start))[0];
  const card = (l) => {
    const ap = l.stage === "booked" ? nextAppt(l) : null;
    return `<div class="lead"><div class="nm">${esc(clientName(l) || "(no name)")}</div>
    <div class="sub"><a href="tel:${esc(l.phone)}">${esc(l.phone)}</a>${l.interest ? " · " + esc(l.interest) : ""}</div>
    <div class="sub">${l.source ? esc(l.source) + " · " : ""}${l.createdAt ? "Added " + fmtDate(l.createdAt) : ""}</div>
    ${ap ? `<div style="margin-top:6px"><span class="tag info">${fmtDate(ap.start)}, ${fmtTime(ap.start)}</span> ${stTag(ap.status)}</div>` : ""}
    ${l.notes ? `<div class="sub" style="margin-top:6px">${esc(String(l.notes).slice(0, 110))}</div>` : ""}
    <div class="row">${l.stage === "tocall" ? `<button class="btn small primary" data-act="contactedlead" data-id="${l.id}">Contacted</button><button class="btn small" data-act="bookfor" data-id="l:${l.id}">Book appointment</button>` : ""}${l.stage !== "came" ? `<button class="btn small" data-act="openwa" data-id="${esc(l.phone)}">WhatsApp</button>` : ""}${l.stage === "contacted" ? `<button class="btn small primary" data-act="bookfor" data-id="l:${l.id}">Book appointment</button>` : ""}${l.stage === "booked" ? `<button class="btn small primary" data-act="cameclinic" data-id="${l.id}">Came to clinic</button><button class="btn small" data-act="bookfor" data-id="l:${l.id}">Book again</button>` : ""}${l.stage === "came" ? `<a class="btn small" href="#/client/${l.clientId}">Open client</a>` : ""}${l.stage !== "came" ? `<button class="btn small ghost" data-act="editlead" data-id="${l.id}">Edit</button>` : ""}${l.stage === "lost" ? `<button class="btn small ghost" data-act="restorelead" data-id="${l.id}">Restore</button>` : l.stage !== "came" ? `<button class="btn small ghost" data-act="lostlead" data-id="${l.id}">Not interested</button>` : ""}</div></div>`;
  };
  return `
  <div class="pagehead"><h1>Leads</h1><span class="sub">A person becomes a client only after they come to the clinic.</span><span class="grow"></span>${alertsAsk}<button class="btn primary" data-act="newlead">+ New lead</button></div>
  <div class="funnel"><div><b>${cnt("tocall")}</b>To call</div><div class="arrow">&rarr;</div><div><b>${cnt("contacted")}</b>Contacted</div><div class="arrow">&rarr;</div><div><b>${booked}</b>Booked appointment</div><div class="arrow">&rarr;</div><div><b>${came}</b>Came to clinic${total ? ` <span class="muted">(${Math.round((came / total) * 100)}% of all leads)</span>` : ""}</div></div>
  <div class="cal-bar"><div class="search">${ICON.search}<input id="ld-q" data-ui="leads.q" placeholder="Search name, phone or interest" value="${esc(U.q)}"></div>
    <select class="sel" data-ui="leads.source"><option value="">All sources</option>${sources.map((s) => `<option ${U.source === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>
    <label class="muted"><input type="checkbox" data-ui="leads.lost" ${U.lost ? "checked" : ""}> Show not interested (${cnt("lost")})</label></div>
  <div class="kan">${STAGES.map(([k, l, tip]) => { const list = by(k).sort((a, b) => (b.cameOn || b.createdAt || "").localeCompare(a.cameOn || a.createdAt || "")); return `<div class="kcol"><h3>${l}<span>${list.length}</span></h3><div class="sub" style="padding:0 6px 10px">${tip}</div>${list.slice(0, shown(k)).map(card).join("") || '<div class="empty">Nobody here</div>'}${list.length > shown(k) ? `<div style="text-align:center"><button class="btn small" data-act="ldmore" data-v="${k}">Show more (${list.length - shown(k)} left)</button></div>` : ""}${U.lost && k === "contacted" ? by("lost").map(card).join("") : ""}</div>`; }).join("")}</div>`;
}
ACT.newlead = () => leadForm({});
ACT.ldmore = (el) => { const U = UI.leads; U.shown = U.shown || {}; U.shown[el.dataset.v] = (U.shown[el.dataset.v] || LEAD_PAGE) + LEAD_PAGE; render(); };
ACT.contactedlead = (el) => { const l = getLead(el.dataset.id); l.stage = "contacted"; save(); render(); };
ACT.editlead = (el) => leadForm({ lead: getLead(el.dataset.id) });
ACT.lostlead = (el) => { const l = getLead(el.dataset.id); l.stage = "lost"; save(); render(); };
ACT.restorelead = (el) => { const l = getLead(el.dataset.id); l.stage = "contacted"; recomputeLeadStage(l); save(); render(); };
ACT.cameclinic = (el) => {
  const l = getLead(el.dataset.id); const now = new Date().toISOString();
  const live = (ix().apptByLead.get(l.id) || []).filter((a) => !["cancelled"].includes(a.status)).sort((a, b) => Math.abs(new Date(a.start) - Date.now()) - Math.abs(new Date(b.start) - Date.now()))[0];
  clientForm({ lead: l, then: () => { if (live && ["scheduled", "confirmed"].includes(live.status)) live.status = "check-in"; save(); } });
};
function leadForm({ lead, preset }) {
  const l = lead || preset || {};
  const m = openModal(`<h2>${lead ? "Edit lead" : "New lead"}</h2><form id="lf" novalidate>
    <div class="grid2">${fld({ name: "firstName", label: "First name", value: l.firstName, req: 1 })}${fld({ name: "lastName", label: "Last name", value: l.lastName })}</div>
    <div class="grid2">${fld({ name: "phone", label: "Phone", type: "tel", value: l.phone, req: 1 })}${fld({ name: "email", label: "Email", type: "email", value: l.email })}</div>
    <div class="grid3">${fld({ name: "interest", label: "Interested in", value: l.interest })}${fld({ name: "source", label: "Source", value: l.source, attrs: 'list="dl-src"' })}${fld({ name: "salesPerson", label: "Sales person", value: l.salesPerson, attrs: 'list="dl-stf"' })}</div>
    ${fld({ name: "notes", label: "Notes", type: "textarea", value: l.notes })}
    <div class="actions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save lead</button></div></form>
    <datalist id="dl-src">${DB.sources.map((s) => `<option value="${esc(s)}">`).join("")}</datalist><datalist id="dl-stf">${DB.staff.map((s) => `<option value="${esc(s.name)}">`).join("")}</datalist>`, "narrow");
  const form = $("#lf", m);
  form.onsubmit = (e) => {
    e.preventDefault(); clearErrs(form); const d = readForm(form); let bad = false;
    if (!d.firstName) { setErr(form, "firstName", "First name is required"); bad = true; }
    if (digits(d.phone).length < 10) { setErr(form, "phone", "Enter a 10-digit phone number"); bad = true; }
    const dc = DB.clients.find((x) => phone10(x.phone) === phone10(d.phone)); if (dc && !bad) { setErr(form, "phone", clientName(dc) + " is already a client with this number"); bad = true; }
    if (bad) return;
    const rec = lead || { id: uid("l"), stage: "contacted", createdAt: new Date().toISOString(), from: "new" };
    Object.assign(rec, d); if (!lead) DB.leads.push(rec);
    if (d.source && !DB.sources.includes(d.source)) DB.sources.push(d.source);
    save(); closeModal(); toast("Lead saved"); render();
  };
}
