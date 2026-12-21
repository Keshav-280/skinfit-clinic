"use strict";
/* ================= billing: invoice list, fully editable invoice, payments, print ================= */
function pageBilling() {
  const U = UI.bill, q = U.q.toLowerCase();
  let rows = liveInvoices().map((i) => ({ i, k: invCalc(i), c: getClient(i.clientId) })).filter(({ i, k, c }) => {
    const d = dateKey(i.date); if (U.from && d < U.from) return false; if (U.to && d > U.to) return false;
    if (U.status && invStatus(k) !== U.status) return false;
    if (q && !(i.no.toLowerCase().includes(q) || clientName(c).toLowerCase().includes(q) || i.items.some((x) => x.name.toLowerCase().includes(q)))) return false;
    return true;
  }).sort((a, b) => b.i.date.localeCompare(a.i.date));
  const per = 40; U.page = Math.min(U.page, Math.max(0, Math.ceil(rows.length / per) - 1));
  const billed = rows.reduce((s, r) => s + r.k.total, 0), paid = rows.reduce((s, r) => s + r.k.paid, 0);
  return `
  <div class="pagehead"><h1>Billing</h1><span class="sub">Every invoice can be edited at any time, even after it is created.</span><span class="grow"></span><button class="btn primary" data-act="newinvoice">+ New invoice</button></div>
  <div class="kpis"><div class="kpi"><b>${rows.length}</b><span>Invoices shown</span></div><div class="kpi blue"><b>${inr0(billed)}</b><span>Billed</span></div><div class="kpi green"><b>${inr0(paid)}</b><span>Received</span></div><div class="kpi red"><b>${inr0(billed - paid)}</b><span>Pending</span></div></div>
  <div class="cal-bar"><div class="search">${ICON.search}<input id="bl-q" data-ui="bill.q" placeholder="Search invoice, client or item" value="${esc(U.q)}"></div>
    ${dpHtml("bill.from", U.from, "From date", true)}<span class="muted">to</span>${dpHtml("bill.to", U.to, "To date", true)}
    <select class="sel" data-ui="bill.status"><option value="">All payment statuses</option><option value="paid" ${U.status === "paid" ? "selected" : ""}>Paid</option><option value="partial" ${U.status === "partial" ? "selected" : ""}>Part paid</option><option value="unpaid" ${U.status === "unpaid" ? "selected" : ""}>Unpaid</option></select></div>
  <div class="tw"><table class="t"><thead><tr><th>Invoice</th><th>Date</th><th>Client</th><th>Items</th><th class="num">Total</th><th class="num">Paid</th><th class="num">Due</th><th>Status</th></tr></thead><tbody>
  ${rows.slice(U.page * per, (U.page + 1) * per).map(({ i, k, c }) => { const st = invStatus(k); return `<tr class="row ${st !== "paid" ? "warn" : ""}" data-go="#/invoice/${i.id}"><td>${esc(i.no)}</td><td class="nowrap">${fmtDate(i.date)}</td><td>${esc(clientName(c))}</td><td class="wrap">${esc(i.items.map((x) => x.name).filter(Boolean).join(", "))}</td><td class="num">${inr0(k.total)}</td><td class="num">${inr0(k.paid)}</td><td class="num">${k.due > 0.5 ? `<b style="color:var(--red)">${inr0(k.due)}</b>` : inr0(0)}</td><td><span class="tag ${INV_TAG[st][0]}">${INV_TAG[st][1]}</span></td></tr>`; }).join("") || `<tr><td colspan="8"><div class="empty"><b>No invoices match</b></div></td></tr>`}
  </tbody></table></div>${pager(rows.length, U.page, per, "bill")}`;
}

/* ---------- catalogue lookups for invoice rows ---------- */
const KINDS = ["Consultation", "Procedure", "Product", "Package", "Other"];
function consultRates() { const m = new Map(); for (const i of DB.invoices.slice().sort((a, b) => a.date.localeCompare(b.date))) for (const x of i.items) if (x.kind === "Consultation" && x.name) m.set(x.name, { rate: x.rate, tax: x.taxPercent }); return m; }
function findCatalog(kind, name) {
  const n = String(name).trim().toLowerCase(); if (!n) return null;
  if (kind === "Procedure") { const p = DB.procedures.find((x) => x.name.toLowerCase() === n); return p && { id: p.id, rate: p.price, tax: p.taxPercent }; }
  if (kind === "Product") { const p = DB.products.find((x) => x.name.toLowerCase() === n); return p && { id: p.id, rate: p.price, tax: p.taxPercent }; }
  if (kind === "Consultation") { for (const [k, v] of consultRates()) if (k.trim().toLowerCase() === n) return { id: "", rate: v.rate, tax: v.tax }; }
  if (kind === "Package") { const p = DB.packages.find((x) => x.name.toLowerCase() === n); return p && { id: p.id, rate: p.price, tax: p.taxPercent || 0 }; }
  return null;
}

/* ---------- invoice editor ---------- */
let EDIT = null;
ACT.newinvoice = (el) => {
  const clientId = el && el.dataset && el.dataset.id && getClient(el.dataset.id) ? el.dataset.id : "";
  closeDrawer();
  const suggested = "SFV/" + fyOf() + "/" + ((DB.counters.invoice || 0) + 1);
  EDIT = { isNew: true, autoNo: suggested, inv: { id: uid("inv"), no: suggested, date: new Date().toISOString(), clientId, items: [], notes: "", salesPerson: "", gstin: DB.clinic.gstin }, pays: [], dirty: false };
  addItem("Consultation", true);
  if (location.hash === "#/invoice/new") render(); else location.hash = "#/invoice/new";
};
function addItem(kind, silent) { EDIT.inv.items.push({ kind, name: "", refId: "", qty: 1, rate: 0, discountType: "amount", discountValue: 0, taxPercent: 0 }); if (!silent) { EDIT.dirty = true; render(); } }
function startEdit(id) {
  if (id === "new") { if (!EDIT || !EDIT.isNew) ACT.newinvoice(); return; }
  if (EDIT && EDIT.inv.id === id && !EDIT.isNew) return;
  const inv = ix().inv.get(id); if (!inv) { EDIT = null; return; }
  EDIT = { isNew: false, inv: clone(inv), pays: clone(DB.payments.filter((p) => p.invoiceId === id)), dirty: false };
}
function editTotals() { const k = invCalc({ ...EDIT.inv, id: "__edit" }); const paid = r2(EDIT.pays.filter((p) => p.status === "success").reduce((s, p) => s + num(p.amount), 0)); return { ...k, paid, due: r2(k.total - paid) }; }
function pageInvoice(id) {
  startEdit(id);
  if (!EDIT) return `<div class="empty"><b>Invoice not found</b><a href="#/billing">Back to billing</a></div>`;
  const inv = EDIT.inv, c = getClient(inv.clientId), t = editTotals();
  const rows = inv.items.map((x, i) => itemRow(x, i, t.lines[i])).join("");
  const dl = (kind, names) => `<datalist id="dl-${kind}">${names.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>`;
  return `
  <div class="pagehead"><h1>${EDIT.isNew ? "New invoice" : "Invoice " + esc(inv.no)}</h1><span class="tag warn ${EDIT.dirty ? "" : "hidden"}" id="dirty">Unsaved changes</span><span class="grow"></span>
    <button class="btn" data-act="previewinv">Preview invoice</button>${EDIT.isNew ? "" : `<button class="btn" data-act="sendinv">Send to client</button>`}${EDIT.isNew ? "" : `<button class="btn danger" data-act="delinv">Delete</button>`}<button class="btn primary" data-act="saveinv">Save invoice</button></div>
  <div class="card screenonly" id="invform"><h3>Invoice details</h3>
    <div class="grid4">${fld({ name: "no", label: "Invoice number", value: inv.no, attrs: 'data-inv="no"' })}${fld({ name: "date", label: "Invoice date", type: "date", value: dateKey(inv.date), attrs: 'data-inv="date"' })}
    ${pickerHtml("client", { value: inv.clientId ? "c:" + inv.clientId : "", label: "Client" })}${fld({ name: "salesPerson", label: "Sales person", value: inv.salesPerson, attrs: 'data-inv="salesPerson" list="dl-staffinv"' })}</div>
    <div class="grid2">${fld({ name: "gstin", label: "Clinic GSTIN on invoice", value: inv.gstin, attrs: 'data-inv="gstin"' })}${fld({ name: "notes", label: "Notes shown on invoice", value: inv.notes, attrs: 'data-inv="notes"' })}</div>
  </div>
  ${EDIT.isNew ? "" : `<div class="card screenonly" id="editnote"><h3>Reason for changing this invoice</h3><div class="field req" data-f="editnote"><label>Write why you are changing it. This is needed to save any change.</label><textarea data-editnote rows="2" placeholder="For example, wrong rate entered, discount approved by Dr Ruby">${esc(EDIT.editNote || "")}</textarea></div>${(inv.editLog || []).length ? `<h4 style="margin:12px 0 4px">Earlier changes</h4>${inv.editLog.slice().reverse().map((x) => `<div style="padding:5px 0;border-top:1px solid var(--line)"><b class="ink">${fmtDT(x.at)}</b> · ${esc(x.note)}</div>`).join("")}` : ""}</div>`}
  <div class="card screenonly"><h3><span class="grow">Items</span>${KINDS.map((k) => `<button class="btn small" data-act="additem" data-k="${k}">+ ${k}</button>`).join("")}</h3>
    <div class="tw"><table class="inv-items" style="width:100%;min-width:900px"><thead><tr><th style="width:120px">Type</th><th>Item</th><th style="width:70px">Qty</th><th style="width:110px">Rate (₹)</th><th style="width:150px">Discount</th><th style="width:80px">Tax %</th><th style="width:110px" class="right">Amount</th><th style="width:34px"></th></tr></thead><tbody id="items">${rows}</tbody></table></div>
    <div class="totals" id="totals">${totalsHtml(t)}</div>
  </div>
  <div class="card screenonly"><h3><span class="grow">Payments on this invoice</span><button class="btn small primary" data-act="addpayrow">+ Add payment</button></h3><div id="pays">${paysHtml()}</div></div>
  <datalist id="dl-staffinv">${DB.staff.map((s) => `<option value="${esc(s.name)}">`).join("")}</datalist>${dl("Procedure", DB.procedures.map((p) => p.name))}${dl("Product", DB.products.map((p) => p.name))}${dl("Consultation", [...consultRates().keys()])}${dl("Package", DB.packages.map((p) => p.name))}${dl("Other", [])}
  <div class="printdoc" id="printdoc"></div>`;
}
function itemRow(x, i, l) {
  const t = l || { total: 0 };
  return `<tr data-i="${i}"><td><select data-it="kind">${KINDS.map((k) => `<option ${k === x.kind ? "selected" : ""}>${k}</option>`).join("")}</select></td>
  <td><input data-it="name" list="dl-${x.kind}" value="${esc(x.name)}" placeholder="Start typing a name"></td>
  <td><input data-it="qty" type="number" min="0" step="1" value="${x.qty}"></td><td><input data-it="rate" type="number" min="0" step="0.01" value="${x.rate}"></td>
  <td style="display:flex;gap:4px"><input data-it="discountValue" type="number" min="0" step="0.01" value="${x.discountValue}"><select data-it="discountType" style="width:64px"><option value="amount" ${x.discountType !== "percent" ? "selected" : ""}>₹</option><option value="percent" ${x.discountType === "percent" ? "selected" : ""}>%</option></select></td>
  <td><select data-it="taxPercent">${[0, 5, 12, 18, 28].map((p) => `<option ${num(x.taxPercent) === p ? "selected" : ""}>${p}</option>`).join("")}</select></td>
  <td class="right ink" data-amt style="padding-top:12px;font-weight:600">${inr(t.total)}</td><td><button class="btn small ghost" data-act="rmitem" data-i="${i}" title="Remove item">&times;</button></td></tr>`;
}
const totalsHtml = (t) => `<div><span>Subtotal</span><span>${inr(t.sub)}</span></div><div><span>Discount</span><span>− ${inr(t.disc)}</span></div><div><span>CGST</span><span>${inr(t.tax / 2)}</span></div><div><span>SGST</span><span>${inr(t.tax / 2)}</span></div>${Math.abs(t.round) >= 0.005 ? `<div><span>Round off</span><span>${t.round > 0 ? "+" : "−"} ${inr(Math.abs(t.round))}</span></div>` : ""}<div class="big"><span>Total</span><span>${inr(t.total)}</span></div><div><span>Paid</span><span style="color:var(--green)">${inr(t.paid)}</span></div><div><b class="ink">Due</b><b style="color:${t.due > 0.5 ? "var(--red)" : "var(--ink)"}">${inr(t.due)}</b></div>`;
function paysHtml() {
  if (!EDIT.pays.some((p) => p.status !== "cancelled")) return `<div class="empty">No payments recorded yet.</div>`;
  return `<table class="inv-items" style="width:100%;min-width:700px"><thead><tr><th>Date</th><th>Amount (₹)</th><th>Method</th><th>Reference</th><th></th></tr></thead><tbody>${EDIT.pays.map((p, i) => p.status === "cancelled" ? "" : `<tr data-p="${i}"><td><input data-pf="date" type="date" value="${dateKey(p.date)}"></td><td><input data-pf="amount" type="number" step="0.01" value="${p.amount}"></td><td><select data-pf="method">${["UPI", "Card", "Cash", "Cheque", "Online", "Other"].map((m) => `<option ${m === p.method ? "selected" : ""}>${m}</option>`).join("")}${["UPI", "Card", "Cash", "Cheque", "Online", "Other"].includes(p.method) ? "" : `<option selected>${esc(p.method)}</option>`}</select></td><td><input data-pf="ref" value="${esc(p.ref || "")}"></td><td><button class="btn small ghost" data-act="rmpay" data-i="${i}">&times;</button></td></tr>`).join("")}</tbody></table>`;
}
function refreshTotals() {
  const t = editTotals(); const tb = $("#totals"); if (tb) tb.innerHTML = totalsHtml(t);
  $$("#items tr[data-i]").forEach((tr, i) => { const c = $("[data-amt]", tr); if (c && t.lines[i]) c.textContent = inr(t.lines[i].total); });
  const d = $("#dirty"); if (d) d.classList.toggle("hidden", !EDIT.dirty);
}
document.addEventListener("input", invInput); document.addEventListener("change", invInput);
function invInput(e) {
  if (!EDIT) return; const t = e.target;
  if (t.dataset.editnote !== undefined) { EDIT.editNote = t.value; const f = $('[data-f="editnote"]'); if (f && t.value.trim()) f.classList.remove("err"); return; }
  if (t.dataset.inv) { let v = t.value; if (t.dataset.inv === "date") v = v ? fromIst(v, "12:00") : EDIT.inv.date; EDIT.inv[t.dataset.inv] = v; EDIT.dirty = true; refreshTotals(); return; }
  const tr = t.closest("tr[data-i]"); const row = t.closest("tr[data-p]");
  if (t.dataset.it && tr) {
    const it = EDIT.inv.items[+tr.dataset.i], k = t.dataset.it; it[k] = ["qty", "rate", "discountValue", "taxPercent"].includes(k) ? num(t.value) : t.value; EDIT.dirty = true;
    if (k === "kind" && e.type === "change") { it.refId = ""; $('[data-it="name"]', tr).setAttribute("list", "dl-" + it.kind); }
    if ((k === "name" || k === "kind") && e.type === "change") { const f = findCatalog(it.kind, it.name); if (f) { it.refId = f.id; it.rate = f.rate; it.taxPercent = f.tax; $('[data-it="rate"]', tr).value = f.rate; $('[data-it="taxPercent"]', tr).value = f.tax; } }
    refreshTotals(); return;
  }
  if (t.dataset.pf && row) { const p = EDIT.pays[+row.dataset.p], k = t.dataset.pf; p[k] = k === "amount" ? num(t.value) : k === "date" ? (t.value ? fromIst(t.value, "12:00") : p.date) : t.value; EDIT.dirty = true; refreshTotals(); }
}
document.addEventListener("pickchange", (e) => { if (!EDIT || !e.target.closest("#invform")) return; const v = $("[name=client]", e.target).value; EDIT.inv.clientId = v ? v.split(":")[1] : ""; EDIT.dirty = true; const d = $("#dirty"); if (d) d.classList.remove("hidden"); });
ACT.additem = (el) => addItem(el.dataset.k);
ACT.rmitem = (el) => { EDIT.inv.items.splice(+el.dataset.i, 1); EDIT.dirty = true; render(); };
ACT.addpayrow = () => { const t = editTotals(); EDIT.pays.push({ id: uid("p"), invoiceId: EDIT.inv.id, clientId: EDIT.inv.clientId, date: new Date().toISOString(), amount: Math.max(0, t.due), method: "UPI", ref: "", status: "success", notes: "" }); EDIT.dirty = true; render(); };
ACT.rmpay = (el) => { EDIT.pays.splice(+el.dataset.i, 1); EDIT.dirty = true; render(); };

/* stock moves for products sold on a new invoice (invoices copied from Cliniceo are left alone) */
function restoreStock(moves) { for (const m of moves || []) { const s = DB.stock.find((x) => x.id === m.stockId), b = s && s.batches.find((x) => x.id === m.batchId); if (b) b.qty += m.qty; } }
function deductStock(item) {
  const s = DB.stock.find((x) => x.id === item.refId || x.name.toLowerCase() === String(item.name).toLowerCase()); if (!s) return { moves: [], short: 0 };
  let need = num(item.qty); const moves = [];
  for (const b of s.batches.slice().sort((a, b) => (a.expiry || "9").localeCompare(b.expiry || "9"))) { if (need <= 0) break; if (b.qty <= 0) continue; const take = Math.min(b.qty, need); b.qty -= take; need -= take; moves.push({ stockId: s.id, batchId: b.id, qty: take }); }
  return { moves, short: need };
}
ACT.saveinv = async () => {
  const inv = EDIT.inv; const errs = [];
  if (!inv.clientId) errs.push("Choose a client.");
  const items = inv.items.filter((x) => x.name.trim());
  if (!items.length) errs.push("Add at least one item with a name.");
  if (!inv.no.trim()) errs.push("Invoice number cannot be empty.");
  if (DB.invoices.some((x) => x.id !== inv.id && x.no === inv.no.trim())) errs.push("Another invoice already uses the number " + inv.no + ".");
  if (errs.length) return toast(errs[0], true);
  if (!EDIT.isNew && EDIT.dirty) {
    const note = (EDIT.editNote || "").trim();
    if (note.length < 3) { const f = $('[data-f="editnote"]'); if (f) { f.classList.add("err"); f.scrollIntoView({ block: "center" }); const ta = $("textarea", f); if (ta) ta.focus(); } return toast("Write the reason for changing this invoice first.", true); }
    inv.editLog = [...(inv.editLog || []), { at: new Date().toISOString(), note }]; EDIT.editNote = "";
  }
  inv.items = items; inv.no = inv.no.trim();
  if (EDIT.isNew && inv.no === EDIT.autoNo) { try { inv.no = "SFV/" + fyOf(inv.date) + "/" + (await nextNo("invoice")); EDIT.autoNo = inv.no; } catch (er) { return toast("Could not get an invoice number. Check the connection and try again.", true); } }
  let short = 0;
  if (!inv.imported) {
    restoreStock(inv.stockMoves); inv.stockMoves = [];
    for (const it of inv.items) if (it.kind === "Product") { const r = deductStock(it); inv.stockMoves.push(...r.moves); short += r.short; }
  }
  const idx = DB.invoices.findIndex((x) => x.id === inv.id);
  if (idx >= 0) DB.invoices[idx] = clone(inv); else DB.invoices.push(clone(inv));
  DB.payments = DB.payments.filter((p) => p.invoiceId !== inv.id).concat(EDIT.pays.map((p) => ({ ...p, invoiceId: inv.id, clientId: inv.clientId })));
  EDIT.isNew = false; EDIT.dirty = false; save();
  toast(short > 0 ? "Saved. Stock was short by " + short + " for a product." : "Invoice saved", short > 0);
  if (location.hash !== "#/invoice/" + inv.id) location.hash = "#/invoice/" + inv.id; else render();
};
ACT.delinv = () => confirmBox("Delete invoice " + EDIT.inv.no + " and its payments?", () => { const id = EDIT.inv.id; if (!EDIT.inv.imported) restoreStock(EDIT.inv.stockMoves); DB.invoices = DB.invoices.filter((x) => x.id !== id); DB.payments = DB.payments.filter((p) => p.invoiceId !== id); EDIT = null; save(); location.hash = "#/billing"; });

/* ---------- the invoice document (same layout as the one Cliniceo makes) ---------- */
const INVOICE_TERMS = [
  "Payment instructions: For services, MONEY ONCE PAID IS NON-REFUNDABLE. Cheques are subject to realization.",
  "Company's Policy: The results of treatments may vary from person to person depending on various factors like medical history, skin type, etc. If sunburn, redness, allergic reactions, etc. occurs after the treatment, the client is required to contact the clinic immediately and follow the advice given by the clinic\u2019s physician. During the treatment procedure, the practitioner may also require the assistance of another trained professional. All sessions may or may not be done by the same practitioner. The services will be delivered strictly on the basis of the things mentioned in this invoice. No extra services/sessions will be provided. Before and after the treatment, photographs will be taken for medical records, following the client\u2019s consent. All disputes are subject to Bengaluru jurisdiction only. For products: Prices inclusive of GST as applicable. GOODS ONCE SOLD CAN NOT BE EXCHANGED OR RETURNED",
];
const plainNum = (n) => String(r2(n));
function lineExtras(l) {
  if (l.kind === "Procedure") { const p = DB.procedures.find((x) => x.name.toLowerCase() === String(l.name).toLowerCase()) || {}; return { unit: p.unit || "Sitting", hsn: p.sac || "--" }; }
  if (l.kind === "Product") { const p = DB.products.find((x) => x.name.toLowerCase() === String(l.name).toLowerCase()) || {}; return { unit: p.unit || "--", hsn: p.hsn || "--" }; }
  return { unit: "--", hsn: "--" };
}
function invoiceDocHtml() {
  const inv = EDIT.inv, c = getClient(inv.clientId) || {}, t = editTotals(), cl = DB.clinic, branch = cl.name + (cl.branch ? "-" + cl.branch : "");
  const age = ageOf(c), status = invStatus(t);
  const rows = t.lines.filter((l) => l.name).map((l, i) => {
    const x = lineExtras(l), disc = l.discountType === "percent" ? num(l.discountValue) + "%" : l.disc > 0 ? inr(l.disc) : "0%";
    return `<tr><td>${i + 1}</td><td>${esc(l.kind)}</td><td>${esc(l.name)}</td><td>${esc(x.unit)}</td><td>${esc(x.hsn)}</td><td>${l.qty}</td><td>${inr(l.rate)}</td><td>${inr(l.base)}</td><td>${disc}</td><td>${inr(l.tax)} (${num(l.taxPercent)}%)</td><td>${inr(l.total)}</td></tr>`;
  }).join("");
  let running = 0;
  const pays = EDIT.pays.filter((p) => p.status === "success").map((p, i) => {
    running = r2(running + num(p.amount));
    return `<tr><td>${fmtDate(p.date)}</td><td>${esc(p.method)}</td><td>${esc(inv.no)}/TR${i + 1}</td><td>${plainNum(t.total)}</td><td>${plainNum(t.tax / 2)}</td><td>${plainNum(t.tax / 2)}</td><td>${plainNum(t.tax)}</td><td>${plainNum(p.amount)}</td><td>${plainNum(Math.max(0, t.total - running))}</td></tr>`;
  }).join("");
  const line = status === "paid" ? "Invoice is fully paid" : status === "partial" ? "Invoice is partially paid. Balance due " + inr(t.due) : "Payment pending. Balance due " + inr(t.due);
  const terms = cl.terms && cl.terms.length ? cl.terms : INVOICE_TERMS;
  return `<div class="idoc">
  <div class="idoc-head"><img class="idoc-logo" src="/branding/skinfit-wellness-logo.svg" alt="SkinFit Wellness">
    <div class="idoc-clinic"><div class="n1">${esc(branch)}</div><b>${esc(cl.legalName || cl.name)}</b><div>${esc(cl.address)}</div><b>GSTIN - ${esc(inv.gstin || cl.gstin)}</b></div>
    <div class="idoc-title"><h1>Tax Invoice</h1><div>Invoice Number - <b>${esc(inv.no)}</b></div><div>Date : <b>${fmtDate(inv.date)}</b></div></div></div>
  <h3 class="idoc-h">Patient Details</h3>
  <div class="idoc-pat"><span>Name : <b>${esc(clientName(c))}</b></span><span>Patient Id : <b>${esc(c.no || "")}</b></span><span>Age/Gender : <b>${age || "NA"}/${esc(c.gender || "NA")}</b></span><span>Phone no. : <b>${esc(c.phone || "")}</b></span></div>
  <table><thead><tr><th>S/N</th><th>Payment For</th><th>Product/Service</th><th>Units</th><th>HSN/SAC Code</th><th>Qty</th><th>Cost/Unit</th><th>Amt</th><th>Discount</th><th>GST</th><th>Total Amt</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="idoc-tot"><div><span>Sub Total:</span><span>${inr(t.sub)}</span></div><div><span>Total Discount:</span><span>${inr(t.disc)}</span></div><div><span>Total CGST:</span><span>${inr(t.tax / 2)}</span></div><div><span>Total SGST:</span><span>${inr(t.tax / 2)}</span></div><div><span>Total Tax:</span><span>${inr(t.tax)}</span></div><div><span>Total:</span><span>${inr(t.total)}</span></div></div>
  <hr class="idoc-rule"><div class="idoc-t2"><h3>Transactions</h3>${pays ? `<table><thead><tr><th>Date</th><th>Payment Method</th><th>Transaction ID</th><th>Total Amount</th><th>CGST</th><th>SGST</th><th>GST</th><th>Paid</th><th>Outstanding Amount</th></tr></thead><tbody>${pays}</tbody></table>` : '<div style="color:var(--peri);margin:8px 0">No payments received yet.</div>'}</div>
  <div class="idoc-status">${esc(line)}</div>${inv.notes ? `<div style="margin-top:10px">${esc(inv.notes)}</div>` : ""}
  <div class="idoc-for">For ${esc(branch)}</div>
  <div class="idoc-terms"><h3>Terms &amp; Conditions</h3>${terms.map((p) => `<p>${esc(p)}</p>`).join("")}</div></div>`;
}
ACT.previewinv = () => {
  openModal(`<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;flex-wrap:wrap"><h2>Invoice preview</h2><span style="display:flex;gap:10px"><button class="btn" data-act="close">Close</button><button class="btn primary" data-act="printinv">Print / save as PDF</button></span></div><div class="idoc-sheet">${invoiceDocHtml()}</div>`, "wide");
};
/* ---------- send the invoice to the client's phone (a private link, sent from the staff member's own WhatsApp) ---------- */
function invoiceCss() {
  let out = "";
  for (const sh of document.styleSheets) { try { for (const r of sh.cssRules) if (r.cssText.includes("idoc") || r.cssText.startsWith(":root")) out += r.cssText + "\n"; } catch (e) {} }
  return out;
}
ACT.sendinv = async (el) => {
  if (EDIT.dirty) return toast("Save the invoice first, then send it.", true);
  const c = getClient(EDIT.inv.clientId), p10 = c ? phone10(c.phone) : "";
  if (p10.length < 10) return toast("This client has no 10-digit phone number saved.", true);
  el.disabled = true;
  try {
    const r = await api("/share", { no: EDIT.inv.no, html: invoiceDocHtml(), css: invoiceCss() });
    const first = (c.firstName || "").trim() || "there", text = `Hi ${first}, here is your invoice ${EDIT.inv.no} from SkinFit Wellness: ${r.url}`;
    const wa = "https://wa.me/91" + p10 + "?text=" + encodeURIComponent(text);
    const m = openModal(`<h2>Send invoice to ${esc(clientName(c))}</h2><p>The invoice has its own private link, which works for ${r.days} days. WhatsApp opens with the message ready for ${esc(c.phone)}; press send there.</p>
      <div class="field"><label>Link</label><input readonly value="${esc(r.url)}" id="sh-url"></div>
      <div class="actions"><button type="button" class="btn" data-act="close">Close</button><button type="button" class="btn" id="sh-copy">Copy link</button><a class="btn primary" id="sh-wa" href="${esc(wa)}" target="_blank" rel="noopener">Open WhatsApp</a></div>`, "narrow");
    $("#sh-copy", m).onclick = async () => { try { await navigator.clipboard.writeText(r.url); toast("Link copied"); } catch (e) { $("#sh-url", m).select(); toast("Press Ctrl+C to copy"); } };
  } catch (e) { toast(e.message || "Could not make the link. Try again.", true); }
  el.disabled = false;
};
ACT.printinv = () => { $("#printdoc").innerHTML = invoiceDocHtml(); window.print(); };

/* ---------- quick payment from a client page ---------- */
ACT.addpay = (el) => {
  const cid = el.dataset.client, invs = (ix().invByClient.get(cid) || []).map((i) => ({ i, k: invCalc(i) })).filter((x) => x.k.due > 0.5);
  if (!invs.length) return toast("This client has nothing pending.");
  const m = openModal(`<h2>Record a payment</h2><form id="pf">${fld({ name: "inv", label: "Invoice", value: invs[0].i.id, options: invs.map((x) => [x.i.id, `${x.i.no} · due ${inr(x.k.due)}`]) })}
  <div class="grid3">${fld({ name: "amount", label: "Amount (₹)", type: "number", value: invs[0].k.due, attrs: 'step="0.01"' })}${fld({ name: "date", label: "Date", type: "date", value: todayKey() })}${fld({ name: "method", label: "Method", options: ["UPI", "Card", "Cash", "Cheque", "Online", "Other"] })}</div>${fld({ name: "ref", label: "Reference (optional)" })}
  <div class="actions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save payment</button></div></form>`, "narrow");
  const f = $("#pf", m); f.inv.onchange = () => { const x = invs.find((y) => y.i.id === f.inv.value); f.amount.value = x.k.due; };
  f.onsubmit = (e) => { e.preventDefault(); const d = readForm(f); if (num(d.amount) <= 0) return setErr(f, "amount", "Enter an amount"); DB.payments.push({ id: uid("p"), invoiceId: d.inv, clientId: cid, date: fromIst(d.date, "12:00"), amount: num(d.amount), method: d.method, ref: d.ref, status: "success", notes: "" }); save(); closeModal(); toast("Payment saved"); render(); };
};
