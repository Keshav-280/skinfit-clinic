"use strict";
/* ================= clients: list, profile, form ================= */
const CLIENT_TYPES = ["In-house", "Referral", "Lead", "Walk-in"];
const typeTag = (c) => (c.clientType ? `<span class="tag">${esc(c.clientType)}</span>` : "");
function pageClients() {
  const U = UI.clients, I = ix();
  const stats = new Map(DB.clients.map((c) => [c.id, clientStats(c.id)]));
  let rows = DB.clients.map((c) => ({ c, s: stats.get(c.id) }));
  const q = U.q.toLowerCase(), qd = digits(U.q);
  if (q) rows = rows.filter(({ c }) => clientName(c).toLowerCase().includes(q) || (qd.length > 2 && digits(c.phone).includes(qd)) || c.no.toLowerCase().includes(q));
  const now = Date.now();
  if (U.kind) rows = rows.filter(({ c }) => (c.clientType || "none") === U.kind);
  if (U.filter === "pending") rows = rows.filter((r) => r.s.pending > 0.5);
  if (U.filter === "recent") rows = rows.filter((r) => r.s.last && now - new Date(r.s.last) < 30 * 864e5);
  const key = { name: (r) => clientName(r.c).toLowerCase(), created: (r) => r.c.createdAt, last: (r) => r.s.last, pending: (r) => r.s.pending, billed: (r) => r.s.billed, visits: (r) => r.s.visits }[U.sort] || ((r) => r.c.createdAt);
  rows.sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * U.dir; });
  const per = 40, pages = Math.ceil(rows.length / per); U.page = Math.min(U.page, Math.max(0, pages - 1));
  const slice = rows.slice(U.page * per, (U.page + 1) * per);
  const totalPending = [...stats.values()].reduce((s, x) => s + Math.max(0, x.pending), 0);
  const upcoming = [...stats.values()].filter((x) => x.next).length;
  const th = (k, l, cls = "") => `<th class="sort ${cls}" data-act="sortclients" data-k="${k}">${l}${U.sort === k ? (U.dir > 0 ? " ▲" : " ▼") : ""}</th>`;
  return `
  <div class="pagehead"><h1>Clients</h1><span class="sub">People who have visited the clinic. People who have not visited yet are in <a href="#/leads">Leads</a>.</span><span class="grow"></span><button class="btn primary" data-act="newclient">+ New client</button></div>
  <div class="kpis">
    <div class="kpi"><b>${DB.clients.length}</b><span>Clients</span></div>
    <div class="kpi green"><b>${DB.clients.filter((c) => stats.get(c.id).last && now - new Date(stats.get(c.id).last) < 30 * 864e5).length}</b><span>Visited in the last 30 days</span></div>
    <div class="kpi red"><b>${inr0(totalPending)}</b><span>Pending payments</span></div>
    <div class="kpi orange"><b>${upcoming}</b><span>With an appointment coming up</span></div>
  </div>
  <div class="cal-bar">
    <div class="search">${ICON.search}<input id="cl-q" placeholder="Search name, phone or ID" value="${esc(U.q)}"></div>
    ${seg("clfilter", [["", "All", "users"], ["pending", "Has pending payment", "wallet"], ["recent", "Visited in last 30 days", "clock"]], U.filter || "", "clfilter")}
    <select class="sel" data-ui="clients.kind" aria-label="Client type"><option value="">All client types</option>${CLIENT_TYPES.map((t) => `<option ${U.kind === t ? "selected" : ""}>${t}</option>`).join("")}<option value="none" ${U.kind === "none" ? "selected" : ""}>Not set</option></select>
  </div>
  <div class="tw"><table class="t"><thead><tr>${th("created", "ID")}${th("name", "Client")}${th("last", "Last visit")}<th>Next appointment</th>${th("visits", "Visits", "num")}${th("billed", "Billed", "num")}<th class="num">Paid</th>${th("pending", "Pending", "num")}</tr></thead><tbody>
  ${slice.map(({ c, s }) => `<tr class="row ${s.pending > 0.5 ? "warn" : ""}" data-go="#/client/${c.id}"><td>${esc(c.no)}</td><td><div class="person"><span class="avatar">${c.photo ? `<img src="${c.photo}" alt="">` : esc(initials(clientName(c)))}</span><span>${esc(clientName(c))}${c.clientType ? " " + typeTag(c) : ""}${teamNames(c).length ? " " + teamTags(c) : ""}<small>${esc(c.phone)}</small></span></div></td><td>${s.last ? fmtDate(s.last) : '<span class="muted">—</span>'}</td><td>${s.next ? fmtDate(s.next) : '<span class="muted">—</span>'}</td><td class="num">${s.visits}</td><td class="num">${inr0(s.billed)}</td><td class="num">${inr0(s.paid)}</td><td class="num">${s.pending > 0.5 ? `<b style="color:var(--red)">${inr0(s.pending)}</b>` : inr0(0)}</td></tr>`).join("") || `<tr><td colspan="8"><div class="empty"><b>No clients match</b>Clear the search or filter.</div></td></tr>`}
  </tbody></table></div>${pager(rows.length, U.page, per, "clients")}`;
}
ACT.sortclients = (el) => { const U = UI.clients; U.dir = U.sort === el.dataset.k ? -U.dir : 1; U.sort = el.dataset.k; U.page = 0; render(); };
ACT.clfilter = (el) => { UI.clients.filter = el.dataset.k; UI.clients.page = 0; render(); };
ACT.newclient = () => clientForm({});
ACT.editclient = (el) => clientForm({ client: getClient(el.dataset.id) });
document.addEventListener("input", (e) => { if (e.target.id === "cl-q") { UI.clients.q = e.target.value; UI.clients.page = 0; const p = e.target.selectionStart; render(); const n = $("#cl-q"); n.focus(); n.setSelectionRange(p, p); } });

/* ---------- client form ---------- */
function clientForm({ client, lead, then }) {
  const c = client || {};
  const src = lead ? { firstName: lead.firstName, lastName: lead.lastName, phone: lead.phone, email: lead.email, source: lead.source, salesPerson: lead.salesPerson, notes: lead.notes, clientType: "Lead" } : {};
  const v = (k, d = "") => (c[k] !== undefined && c[k] !== "" ? c[k] : src[k] !== undefined ? src[k] : d);
  const a = c.address || {};
  const hin = Number(c.heightIn) || 0, ft = hin ? Math.floor(hin / 12) : "", inch = hin ? Math.round(hin % 12) : "";
  const ev = (c.events && c.events[0]) || {};
  const head = lead ? `Came to clinic: create client for ${esc(clientName(lead))}` : client ? "Edit client" : "New client";
  const m = openModal(`<h2>${head}</h2><p class="sub" style="margin:0 0 4px">${lead ? "This person has now visited, so they become a client. Check the details below." : "Fields marked * are required."}</p>
  <form id="cf" novalidate>
    <div style="display:flex;gap:18px;align-items:flex-start;margin-top:6px"><div style="flex:1">
      <div class="grid2">${fld({ name: "firstName", label: "First name", value: v("firstName"), req: 1 })}${fld({ name: "lastName", label: "Last name", value: v("lastName") })}</div>
      <div class="grid3">${fld({ name: "gender", label: "Gender", value: v("gender"), options: [["", "Select"], "Female", "Male", "Other"] })}${fld({ name: "dob", label: "Date of birth", type: "date", value: v("dob") ? String(v("dob")).slice(0, 10) : "" })}${fld({ name: "age", label: "Age (years)", type: "number", value: ageOf(c) || "", attrs: 'min="0" max="120"' })}</div>
    </div><div style="text-align:center;margin-top:14px"><div class="avatar big" id="cf-av" style="margin:auto">${c.photo ? `<img src="${c.photo}" alt="">` : esc(initials(clientName(c)) || "+")}</div><label class="btn small" style="margin-top:8px;cursor:pointer">Add photo<input type="file" accept="image/*" id="cf-photo" hidden></label></div></div>
    <div class="grid2">${fld({ name: "phone", label: "Primary contact number", type: "tel", value: v("phone"), req: 1, attrs: 'placeholder="+91 74104 10123"' })}${fld({ name: "phone2", label: "Secondary contact number", type: "tel", value: v("phone2") })}</div>
    <div class="grid2">${fld({ name: "email", label: "Email ID", type: "email", value: v("email") })}${fld({ name: "occupation", label: "Occupation", value: v("occupation") })}</div>
    <div class="grid4">${fld({ name: "ft", label: "Height (feet)", type: "number", value: ft, attrs: 'min="0" max="8"' })}${fld({ name: "inch", label: "Height (inch)", type: "number", value: inch, attrs: 'min="0" max="11"' })}${fld({ name: "weight", label: "Weight (kg)", type: "number", value: v("weight"), attrs: 'step="0.1"' })}${fld({ name: "bmi", label: "BMI (auto)", value: v("bmi"), attrs: "readonly" })}</div>
    ${fld({ name: "tags", label: "Tags (separate with commas)", value: (c.tags || []).join(", "), attrs: 'list="dl-tags"' })}
    <h4 style="margin:18px 0 0">Address</h4>
    ${fld({ name: "flat", label: "Flat number / building / floor", value: a.flat })}
    <div class="grid2">${fld({ name: "locality", label: "Area / locality", value: a.locality })}${fld({ name: "city", label: "City", value: a.city })}</div>
    <div class="grid3">${fld({ name: "state", label: "State", value: a.state })}${fld({ name: "country", label: "Country", value: a.country || "India" })}${fld({ name: "pin", label: "Pin code", value: a.pin })}</div>
    <h4 style="margin:18px 0 0">How they found us</h4>
    <div class="grid4">${fld({ name: "source", label: "Source (social media / walk-in…)", value: v("source"), attrs: 'list="dl-sources"' })}${fld({ name: "clientType", label: "Client type", value: v("clientType"), options: [["", "Not set"], ...CLIENT_TYPES] })}${fld({ name: "salesPerson", label: "Sales person", value: v("salesPerson"), attrs: 'list="dl-staff"' })}${fld({ name: "referredBy", label: "Referred by", value: v("referredBy") })}</div>
    <h4 style="margin:18px 0 8px">Doctors / therapists (choose one or more)</h4><div class="pills" style="margin-bottom:14px">${staffList().map((s) => `<label class="pillchk"><input type="checkbox" name="team:${s.id}" ${(c.team || []).includes(s.id) ? "checked" : ""}><span>${esc(s.name)}</span></label>`).join("")}</div>
    ${fld({ name: "gstin", label: "Customer GSTIN (for invoices)", value: c.gstin })}
    ${fld({ name: "medicalHistory", label: "Medical history", type: "textarea", value: c.medicalHistory })}
    ${fld({ name: "notes", label: "Notes", type: "textarea", value: v("notes") })}
    <h4 style="margin:18px 0 0">Special date</h4>
    <div class="grid3">${fld({ name: "evType", label: "Event type", value: ev.type, attrs: 'placeholder="Birthday, anniversary…"' })}${fld({ name: "evDate", label: "Date", type: "date", value: ev.date ? String(ev.date).slice(0, 10) : "" })}${fld({ name: "evNotes", label: "Notes", value: ev.notes })}</div>
    <div class="actions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">${lead ? "Create client" : "Save client"}</button></div>
  </form>
  <datalist id="dl-tags">${DB.tags.map((t) => `<option value="${esc(t)}">`).join("")}</datalist><datalist id="dl-sources">${DB.sources.map((t) => `<option value="${esc(t)}">`).join("")}</datalist><datalist id="dl-staff">${DB.staff.map((s) => `<option value="${esc(s.name)}">`).join("")}</datalist>`, "wide");
  let photo = c.photo || "";
  const form = $("#cf", m);
  const bmi = () => { const f = num(form.ft.value), i = num(form.inch.value), w = num(form.weight.value); const h = (f * 12 + i) * 0.0254; form.bmi.value = h > 0 && w > 0 ? (w / (h * h)).toFixed(1) : ""; };
  ["ft", "inch", "weight"].forEach((n) => form[n].addEventListener("input", bmi));
  form.dob.addEventListener("change", () => { if (form.dob.value) form.age.value = Math.floor((Date.now() - new Date(form.dob.value)) / 31557600000); });
  $("#cf-photo", m).onchange = (e) => {
    const f = e.target.files[0]; if (!f) return; const img = new Image(); const url = URL.createObjectURL(f);
    img.onload = () => { const s = 160, cv = document.createElement("canvas"); cv.width = cv.height = s; const x = cv.getContext("2d"); const k = Math.max(s / img.width, s / img.height); x.drawImage(img, (s - img.width * k) / 2, (s - img.height * k) / 2, img.width * k, img.height * k); photo = cv.toDataURL("image/jpeg", 0.8); $("#cf-av", m).innerHTML = `<img src="${photo}" alt="">`; URL.revokeObjectURL(url); };
    img.src = url;
  };
  form.onsubmit = async (e) => {
    e.preventDefault(); clearErrs(form);
    const d = readForm(form); let bad = false;
    if (!d.firstName) { setErr(form, "firstName", "First name is required"); bad = true; }
    if (digits(d.phone).length < 10) { setErr(form, "phone", "Enter a 10-digit phone number"); bad = true; }
    const dup = DB.clients.find((x) => x.id !== c.id && phone10(x.phone) === phone10(d.phone) && digits(d.phone).length >= 10);
    if (dup && !bad) { setErr(form, "phone", "Already registered to " + clientName(dup) + " (" + dup.no + ")"); bad = true; }
    if (bad) { const f = $(".field.err input", form); if (f) f.focus(); return; }
    const sbtn = $("button[type=submit]", form); sbtn.disabled = true;
    let no = ""; if (!c.id) { try { no = "SFV" + (await nextNo("client")); } catch (er) { sbtn.disabled = false; return toast("Could not get a client number. Check the connection and try again.", true); } }
    const rec = c.id ? c : { id: lead ? lead.id : uid("c"), no, createdAt: new Date().toISOString(), events: [], tags: [] };
    Object.assign(rec, { firstName: d.firstName, lastName: d.lastName, gender: d.gender, dob: d.dob, yob: d.dob ? "" : d.age ? String(new Date().getFullYear() - +d.age) : "", phone: d.phone, phone2: d.phone2, email: d.email, occupation: d.occupation, heightIn: d.ft || d.inch ? num(d.ft) * 12 + num(d.inch) : "", weight: d.weight, bmi: d.bmi, tags: d.tags.split(",").map((s) => s.trim()).filter(Boolean), address: { flat: d.flat, locality: d.locality, city: d.city, state: d.state, country: d.country, pin: d.pin }, source: d.source, salesPerson: d.salesPerson, referredBy: d.referredBy, gstin: d.gstin, medicalHistory: d.medicalHistory, notes: d.notes, photo, events: d.evType || d.evDate ? [{ type: d.evType, date: d.evDate, notes: d.evNotes }] : [] });
    rec.clientType = d.clientType;
    rec.team = Object.keys(d).filter((k) => k.startsWith("team:") && d[k]).map((k) => k.slice(5));
    for (const t of rec.tags) if (!DB.tags.includes(t)) DB.tags.push(t);
    if (d.source && !DB.sources.includes(d.source)) DB.sources.push(d.source);
    if (!c.id) { DB.clients.push(rec); }
    if (lead) {
      lead.stage = "came"; lead.clientId = rec.id; lead.cameOn = new Date().toISOString();
      for (const a of DB.appointments) if (a.leadId === lead.id) { a.clientId = rec.id; a.leadId = ""; }
    }
    save(); closeModal(); toast(lead ? clientName(rec) + " is now a client" : "Client saved");
    if (then) { then(rec); render(); } else if (!c.id) location.hash = "#/client/" + rec.id; else render();
  };
}

/* ---------- one-page client profile ---------- */
UI.cp = { view: "table", month: null };
function pageClient(id) {
  const c = getClient(id);
  if (!c) return `<div class="empty"><b>Client not found</b><a href="#/clients">Back to clients</a></div>`;
  const I = ix(), s = clientStats(id), U = UI.cp;
  const appts = (I.apptByClient.get(id) || []).slice().sort((a, b) => b.start.localeCompare(a.start));
  const invs = (I.invByClient.get(id) || []).slice().sort((a, b) => b.date.localeCompare(a.date));
  const pays = DB.payments.filter((p) => p.clientId === id && p.status === "success" && !I.void.has(p.invoiceId)).sort((a, b) => b.date.localeCompare(a.date));
  const pk = DB.clientPackages.filter((p) => p.clientId === id);
  const visits = DB.visits.filter((v) => v.clientId === id).sort((a, b) => b.date.localeCompare(a.date));
  const rx = DB.prescriptions.filter((r) => r.clientId === id).sort((a, b) => b.date.localeCompare(a.date));
  const a = c.address || {}, addr = [a.flat, a.locality, a.city, a.state, a.country, a.pin].filter(Boolean).join(", ");
  const age = ageOf(c), hin = Number(c.heightIn) || 0;
  const kv = (k, v) => (v ? `<dt>${k}</dt><dd>${v}</dd>` : "");
  const pct = s.billed > 0 ? Math.min(100, (s.paid / s.billed) * 100) : 0;
  const month = U.month || todayKey().slice(0, 7);
  return `
  <div class="prof-head">
    <span class="avatar big">${c.photo ? `<img src="${c.photo}" alt="">` : esc(initials(clientName(c)))}</span>
    <div style="flex:1;min-width:220px"><h1>${esc(clientName(c))}</h1>${c.clientType || teamNames(c).length ? `<div style="margin:4px 0">${typeTag(c)} ${teamTags(c)}</div>` : ""}<div class="sub">${esc(c.no)}${c.gender ? " · " + esc(c.gender) : ""}${age ? " · " + age + " years" : ""} · <a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>${c.email ? " · " + esc(c.email) : ""}</div><div style="margin-top:6px">${(c.tags || []).map((t) => `<span class="tag info">${esc(t)}</span> `).join("")}</div></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn primary" data-act="bookfor" data-id="c:${c.id}">Book appointment</button><button class="btn" data-act="newinvoice" data-id="${c.id}">New invoice</button><button class="btn" data-act="openwa" data-id="${esc(c.phone)}">WhatsApp chat</button><button class="btn" data-act="editclient" data-id="${c.id}">Edit details</button></div>
  </div>
  <div class="profile"><div>
    <div class="card"><h3>Details</h3><dl class="kv">
      ${kv("Phone", esc(c.phone))}${kv("Other phone", esc(c.phone2))}${kv("Email", esc(c.email))}${kv("Gender", esc(c.gender))}${kv("Date of birth", c.dob ? fmtDate(c.dob) : "")}${kv("Age", age ? age + " years" : "")}
      ${kv("Height", hin ? Math.floor(hin / 12) + " ft " + Math.round(hin % 12) + " in" : "")}${kv("Weight", c.weight ? esc(c.weight) + " kg" : "")}${kv("BMI", esc(c.bmi))}${kv("Occupation", esc(c.occupation))}
      ${kv("Address", esc(addr))}${kv("Source", esc(c.source))}${kv("Client type", esc(c.clientType))}${kv("Doctors / therapists", teamNames(c).map(esc).join(", "))}${kv("Sales person", esc(c.salesPerson))}${kv("Referred by", esc(c.referredBy))}${kv("GSTIN", esc(c.gstin))}
      ${kv("Medical history", esc(c.medicalHistory))}${kv("Notes", esc(c.notes))}${(c.events || []).map((e) => kv(esc(e.type || "Special date"), `${e.date ? fmtDate(e.date) : ""} ${esc(e.notes || "")}`)).join("")}${kv("Registered", fmtDate(c.createdAt))}
    </dl></div>
    <div class="card"><h3>Payments</h3>
      <div style="display:flex;justify-content:space-between"><span>Billed</span><b class="ink">${inr(s.billed)}</b></div>
      <div style="display:flex;justify-content:space-between"><span>Paid</span><b style="color:var(--green)">${inr(s.paid)}</b></div>
      <div class="bar" style="margin:8px 0"><i style="width:${pct}%"></i></div>
      <div style="display:flex;justify-content:space-between"><span>Pending</span><b style="color:${s.pending > 0.5 ? "var(--red)" : "var(--ink)"}">${inr(Math.max(0, s.pending))}</b></div>
      ${s.pending > 0.5 ? `<button class="btn primary small" style="margin-top:12px" data-act="addpay" data-client="${c.id}">Record a payment</button>` : ""}
    </div>
  </div><div>
    <div class="jump noprint">${seg("cjump", [["sec-appts", "Appointments (" + appts.length + ")", "cal", 'data-id="sec-appts"'], ["sec-inv", "Invoices and payments (" + invs.length + ")", "receipt", 'data-id="sec-inv"'], ["sec-pk", "Packages (" + pk.length + ")", "box", 'data-id="sec-pk"'], ["sec-notes", "Visit notes (" + (visits.length + rx.length) + ")", "note", 'data-id="sec-notes"']], "sec-appts", "jumpto")}</div>
    <div class="card" id="sec-appts"><h3><span class="grow">Appointments</span>${seg("cpview", [["table", "Table", "table"], ["calendar", "Calendar", "cal"]], U.view, "cpview")}<button class="btn small primary" data-act="bookfor" data-id="c:${c.id}">+ Book</button></h3>
      ${U.view === "table" ? clientApptTable(appts) : clientMonthCal(appts, month)}
    </div>
    <div class="card" id="sec-inv"><h3><span class="grow">Invoices and payments</span><button class="btn small primary" data-act="newinvoice" data-id="${c.id}">+ New invoice</button></h3>
      ${invs.length ? `<table class="t"><thead><tr><th>Invoice</th><th>Date</th><th>Items</th><th class="num">Total</th><th class="num">Due</th><th>Status</th></tr></thead><tbody>${invs.map((i) => { const k = invCalc(i), st = invStatus(k); return `<tr class="row ${st !== "paid" ? "warn" : ""}" data-go="#/invoice/${i.id}"><td>${esc(i.no)}</td><td>${fmtDate(i.date)}</td><td class="wrap">${esc(i.items.map((x) => x.name).filter(Boolean).join(", "))}</td><td class="num">${inr0(k.total)}</td><td class="num">${inr0(Math.max(0, k.due))}</td><td><span class="tag ${INV_TAG[st][0]}">${INV_TAG[st][1]}</span></td></tr>`; }).join("")}</tbody></table>` : `<div class="empty"><b>No invoices yet</b></div>`}
      ${pays.length ? `<h4 style="margin:12px 0 4px">Payments received</h4><table class="t plain"><thead><tr><th>Date</th><th>Invoice</th><th>Method</th><th class="num">Amount</th></tr></thead><tbody>${pays.map((p) => `<tr><td>${fmtDate(p.date)}</td><td>${esc((ix().inv.get(p.invoiceId) || {}).no || "")}</td><td>${esc(p.method)}${p.status === "cancelled" ? ' <span class="tag bad">cancelled</span>' : ""}</td><td class="num">${inr(p.amount)}</td></tr>`).join("")}</tbody></table>` : ""}
    </div>
    <div class="card" id="sec-pk"><h3><span class="grow">Packages</span><button class="btn small primary" data-act="sellpackage" data-client="${c.id}">+ Sell a package</button></h3>${clientPackagesHtml(pk) || '<div class="empty"><b>No packages</b>Sell a package to track sessions used and left.</div>'}</div>
    <div class="card" id="sec-notes"><h3>Visit notes and prescriptions</h3>
      ${visits.length || rx.length ? [...visits.map((v) => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><b class="ink">${fmtDate(v.date)}</b> <span class="muted">${esc(staffName(v.staffId))}</span><div>${esc([...v.instructions, ...v.procedures.map((p) => p.name + (p.notes ? " (" + p.notes + ")" : "")), ...v.medicines.map((m) => [m.name, m.doses, m.frequency, m.duration].filter(Boolean).join(" "))].join("; "))}</div></div>`), ...rx.map((r) => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><b class="ink">${fmtDate(r.date)}</b> <span class="muted">Prescription · ${esc(r.doctor)}</span> <span class="tag ${r.status === "dispensed" ? "good" : "warn"}">${esc(title(r.status))}</span><div>${esc(r.medicines.map((m) => [m.name, m.doses, m.frequency, m.duration].filter(Boolean).join(" ")).join("; "))}</div></div>`)].join("") : '<div class="empty"><b>No notes yet</b></div>'}
    </div>
  </div></div>`;
}
function clientApptTable(appts) {
  if (!appts.length) return `<div class="empty"><b>No appointments yet</b></div>`;
  return `<table class="t"><thead><tr><th>Date</th><th>Appointment for</th><th>Doctor</th><th>Type</th><th>Status</th></tr></thead><tbody>${appts.map((a) => `<tr class="row" data-act="openappt" data-id="${a.id}"><td class="nowrap">${fmtDate(a.start)}, ${fmtTime(a.start)}</td><td class="wrap">${forHtml(a)}</td><td>${esc(staffName(a.staffId))}</td><td>${esc(a.type)}</td><td>${statusSelect(a)}</td></tr>`).join("")}</tbody></table>`;
}
function clientMonthCal(appts, month) {
  const [y, m] = month.split("-").map(Number), first = month + "-01", startDow = (keyDow(first) + 6) % 7, days = new Date(y, m, 0).getDate();
  const by = {}; for (const a of appts) (by[dateKey(a.start)] = by[dateKey(a.start)] || []).push(a);
  let cells = ""; for (let i = 0; i < startDow; i++) cells += "<div></div>";
  for (let d = 1; d <= days; d++) {
    const k = month + "-" + String(d).padStart(2, "0"), list = by[k] || [];
    cells += `<div style="min-height:70px;border:1px solid var(--line);border-radius:8px;padding:4px;${k === todayKey() ? "outline:2px solid var(--brand)" : ""}"><small class="muted">${d}</small>${list.map((a) => `<div class="ev s-${a.status}" style="position:static;margin-top:3px;padding:2px 6px" data-act="openappt" data-id="${a.id}" title="${esc(STATUS_LABEL[a.status])}">${fmtTime(a.start)} ${esc(a.for || "Not recorded")}</div>`).join("")}</div>`;
  }
  return `<div class="cal-bar"><button class="btn small" data-act="cpmonth" data-d="-1">&lsaquo;</button><b class="ink">${MON[m - 1]} ${y}</b><button class="btn small" data-act="cpmonth" data-d="1">&rsaquo;</button></div><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((x) => `<div class="muted right" style="padding:0 4px">${x}</div>`).join("")}${cells}</div>`;
}
ACT.cpview = (el) => { UI.cp.view = el.dataset.v; render(); };
ACT.cpmonth = (el) => { const [y, m] = (UI.cp.month || todayKey().slice(0, 7)).split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + +el.dataset.d, 1)); UI.cp.month = d.toISOString().slice(0, 7); render(); };
let spyLock = 0;
ACT.jumpto = (el, ev) => {
  ev.preventDefault(); const t = document.getElementById(el.dataset.id); if (!t) return;
  setJumpActive(el.dataset.id); spyLock = Date.now() + 900; // the highlight is already there, do not let scrolling flick it through the other sections
  t.scrollIntoView({ behavior: "smooth", block: "start" });
};
function setJumpActive(id) {
  const track = $('[data-seg="cjump"]'); if (!track) return;
  $$("button", track).forEach((b) => { const on = b.dataset.v === id; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
  placeSeg(track, true);
}
/* as the page scrolls, the highlight follows the section in view */
function jumpSpy() {
  if (Date.now() < spyLock || !$('[data-seg="cjump"]')) return;
  const top = $("#app").getBoundingClientRect().top + 110; let cur = "sec-appts";
  for (const id of ["sec-appts", "sec-inv", "sec-pk", "sec-notes"]) { const e = document.getElementById(id); if (e && e.getBoundingClientRect().top <= top) cur = id; }
  const now = $('[data-seg="cjump"] button.on'); if (!now || now.dataset.v !== cur) setJumpActive(cur);
}
