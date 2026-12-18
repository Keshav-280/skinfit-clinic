"use strict";
/* ================= pharmacy manager: stock, purchases, vendors, prescriptions, sales ================= */
const PH_TABS = [["stock", "Stock"], ["purchases", "Purchases"], ["vendors", "Vendors"], ["prescriptions", "Prescriptions"], ["sales", "Sales"]];
const vendorOf = (id) => (DB.vendors.find((v) => v.id === id) || {}).name || "";
const stockQty = (s) => s.batches.reduce((t, b) => t + num(b.qty), 0);
function stockFlags(s) {
  const now = new Date().toISOString(), soon = new Date(Date.now() + 60 * 864e5).toISOString() // Cliniceo warns 2 months before expiry;
  const live = s.batches.filter((b) => num(b.qty) > 0);
  const expired = live.filter((b) => b.expiry && b.expiry < now), near = live.filter((b) => b.expiry && b.expiry >= now && b.expiry <= soon);
  const next = live.filter((b) => b.expiry && b.expiry >= now).map((b) => b.expiry).sort()[0] || "";
  return { qty: stockQty(s), low: num(s.threshold) > 0 && stockQty(s) < num(s.threshold) && s.status !== "inactive", expired: expired.length, near: near.length, next };
}
function pagePharmacy() {
  const U = UI.pharm;
  return `
  <div class="pagehead"><h1>Pharmacy</h1><span class="sub">Stock, purchases, vendors and prescriptions in one place.</span><span class="grow"></span>${seg("phtab", PH_TABS.map(([k, l]) => [k, l, { stock: "box", purchases: "truck", vendors: "users", prescriptions: "doc", sales: "chart" }[k]]), U.tab, "phtab")}</div>
  ${{ stock: phStock, purchases: phPurchases, vendors: phVendors, prescriptions: phRx, sales: phSales }[U.tab]()}`;
}
ACT.phtab = (el) => { UI.pharm.tab = el.dataset.v; UI.pharm.page = 0; UI.pharm.q = ""; render(); };

function phStock() {
  const U = UI.pharm, q = U.q.toLowerCase();
  const rows = DB.stock.map((s) => ({ s, f: stockFlags(s) }));
  const kp = { n: rows.length, low: rows.filter((r) => r.f.low).length, near: rows.filter((r) => r.f.near).length, exp: rows.filter((r) => r.f.expired).length };
  let list = rows.filter((r) => (!q || r.s.name.toLowerCase().includes(q)) && (!U.flag || (U.flag === "low" && r.f.low) || (U.flag === "near" && r.f.near) || (U.flag === "exp" && r.f.expired)));
  list.sort((a, b) => a.s.name.localeCompare(b.s.name));
  const per = 50; U.page = Math.min(U.page, Math.max(0, Math.ceil(list.length / per) - 1));
  return `
  <div class="kpis"><div class="kpi"><b>${kp.n}</b><span>Products in stock list</span></div><div class="kpi red"><b>${kp.low}</b><span>Below reorder level</span></div><div class="kpi orange"><b>${kp.near}</b><span>Expiring within 2 months</span></div><div class="kpi red"><b>${kp.exp}</b><span>Already expired (still in stock)</span></div></div>
  <div class="cal-bar"><div class="search">${ICON.search}<input id="ph-q" data-ui="pharm.q" placeholder="Search by product name" value="${esc(U.q)}"></div>
    ${seg("phflag", [["", "All", "list"], ["low", "Reorder", "alert"], ["near", "Near expiry", "clock"], ["exp", "Expired", "x"]], U.flag || "", "phflag")}<span class="grow" style="flex:1"></span>
    <button class="btn" data-act="phpo">Reorder list</button><button class="btn primary" data-act="addstock">+ Add stock</button></div>
  <div class="tw"><table class="t"><thead><tr><th>Product</th><th>Category</th><th>Unit</th><th class="num">Sale price</th><th class="num">In stock</th><th class="num">Reorder at</th><th>Next expiry</th><th></th></tr></thead><tbody>
  ${list.slice(U.page * per, (U.page + 1) * per).map(({ s, f }) => `<tr class="row ${f.low || f.expired ? "warn" : f.near ? "amber" : ""}" data-act="phopen" data-id="${s.id}"><td class="wrap"><b class="ink">${esc(s.name)}</b></td><td>${esc(title(s.category))}</td><td>${esc(s.unit)}</td><td class="num">${inr(s.price)}</td><td class="num ${f.low ? "ink" : ""}" ${f.low ? 'style="color:var(--red);font-weight:700"' : ""}>${f.qty}</td><td class="num">${s.threshold || "—"}</td><td>${f.next ? fmtDate(f.next) : '<span class="muted">—</span>'}${f.expired ? ' <span class="tag bad">expired batch</span>' : f.near ? ' <span class="tag warn">near expiry</span>' : ""}</td><td>${U.open[s.id] ? "▾" : "▸"}</td></tr>${U.open[s.id] ? `<tr><td colspan="8" style="background:#FAF8F5;border-radius:10px"><table class="t plain" style="margin:0"><thead><tr><th>Batch</th><th>Expiry</th><th class="num">Left</th><th class="num">Cost</th><th class="num">Price</th><th class="num">MRP</th><th>Vendor</th><th></th></tr></thead><tbody>${s.batches.map((b) => `<tr><td>${esc(b.batchNo)}</td><td>${b.expiry ? fmtDate(b.expiry) : "—"}</td><td class="num">${b.qty}</td><td class="num">${inr(b.cost)}</td><td class="num">${inr(b.price)}</td><td class="num">${inr(b.mrp)}</td><td>${esc(vendorOf(b.vendorId))}</td><td><button class="btn small ghost" data-act="editbatch" data-s="${s.id}" data-b="${b.id}">Adjust</button></td></tr>`).join("") || '<tr><td colspan="8" class="muted">No batches. Use “Add stock”.</td></tr>'}</tbody></table></td></tr>` : ""}`).join("") || `<tr><td colspan="8"><div class="empty"><b>No products match</b></div></td></tr>`}
  </tbody></table></div>${pager(list.length, U.page, per, "pharm")}`;
}
ACT.phflag = (el) => { UI.pharm.flag = el.dataset.k; UI.pharm.page = 0; render(); };
ACT.phopen = (el) => { UI.pharm.open[el.dataset.id] = !UI.pharm.open[el.dataset.id]; render(); };
ACT.phpo = () => {
  const low = DB.stock.map((s) => ({ s, f: stockFlags(s) })).filter((r) => r.f.low).sort((a, b) => a.s.name.localeCompare(b.s.name));
  const text = low.map((r) => `${r.s.name} — in stock ${r.f.qty}, reorder level ${r.s.threshold}`).join("\n");
  const m = openModal(`<h2>Reorder list</h2><p class="sub">${low.length} products are below their reorder level.</p><textarea style="width:100%;height:280px;border:1px solid var(--line);border-radius:12px;padding:12px" readonly>${esc(text)}</textarea><div class="actions"><button class="btn" data-act="close">Close</button><button class="btn primary" id="cp">Copy list</button></div>`, "narrow");
  $("#cp", m).onclick = () => { navigator.clipboard.writeText(text).then(() => toast("Copied"), () => toast("Select the text and copy it", true)); };
};
function batchFields(b = {}) {
  return `<div class="grid3">${fld({ name: "batchNo", label: "Batch number", value: b.batchNo })}${fld({ name: "expiry", label: "Expiry date", type: "date", value: b.expiry ? b.expiry.slice(0, 10) : "" })}${fld({ name: "qty", label: "Quantity", type: "number", value: b.qty ?? "", req: 1 })}</div>
  <div class="grid3">${fld({ name: "cost", label: "Cost price (₹)", type: "number", value: b.cost ?? "", attrs: 'step="0.01"' })}${fld({ name: "price", label: "Selling price (₹)", type: "number", value: b.price ?? "", attrs: 'step="0.01"' })}${fld({ name: "mrp", label: "MRP (₹)", type: "number", value: b.mrp ?? "", attrs: 'step="0.01"' })}</div>
  ${fld({ name: "vendorId", label: "Vendor", value: b.vendorId || "", options: [["", "Not recorded"], ...DB.vendors.map((v) => [v.id, v.name])] })}`;
}
ACT.addstock = () => {
  if (!DB.stock.length) return toast("Add a product in the Catalogue first.", true);
  const m = openModal(`<h2>Add stock</h2><form id="as" novalidate>${fld({ name: "sid", label: "Product", options: DB.stock.slice().sort((a, b) => a.name.localeCompare(b.name)).map((s) => [s.id, s.name]) })}${batchFields({})}<div class="actions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Add to stock</button></div></form>`, "narrow");
  const f = $("#as", m);
  f.onsubmit = (e) => { e.preventDefault(); clearErrs(f); const d = readForm(f); if (num(d.qty) <= 0) return setErr(f, "qty", "Enter a quantity"); const s = DB.stock.find((x) => x.id === d.sid); s.batches.push({ id: uid("b"), batchNo: d.batchNo, expiry: d.expiry ? fromIst(d.expiry, "12:00") : "", qty: num(d.qty), qtyIn: num(d.qty), cost: num(d.cost), price: num(d.price) || s.price, mrp: num(d.mrp), vendorId: d.vendorId, addedOn: new Date().toISOString() }); if (num(d.price)) { s.price = num(d.price); const p = DB.products.find((x) => x.id === s.id); if (p) p.price = s.price; } save(); closeModal(); toast("Stock added"); UI.pharm.open[s.id] = true; render(); };
};
ACT.editbatch = (el, ev) => {
  ev.stopPropagation(); const s = DB.stock.find((x) => x.id === el.dataset.s), b = s.batches.find((x) => x.id === el.dataset.b);
  const m = openModal(`<h2>Adjust batch: ${esc(s.name)}</h2><form id="eb" novalidate>${batchFields(b)}<div class="actions"><button type="button" class="btn danger" id="eb-del" style="margin-right:auto">Remove batch</button><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`, "narrow");
  const f = $("#eb", m);
  $("#eb-del", m).onclick = () => confirmBox("Remove this batch from stock?", () => { s.batches = s.batches.filter((x) => x.id !== b.id); save(); closeModal(); render(); });
  f.onsubmit = (e) => { e.preventDefault(); const d = readForm(f); Object.assign(b, { batchNo: d.batchNo, expiry: d.expiry ? fromIst(d.expiry, "12:00") : "", qty: num(d.qty), cost: num(d.cost), price: num(d.price), mrp: num(d.mrp), vendorId: d.vendorId }); save(); closeModal(); render(); };
};

function phPurchases() {
  const U = UI.pharm, q = U.q.toLowerCase();
  const list = DB.purchases.filter((p) => !q || p.vendor.toLowerCase().includes(q) || p.no.toLowerCase().includes(q) || String(p.invoiceNo).toLowerCase().includes(q)).sort((a, b) => b.date.localeCompare(a.date));
  const total = list.reduce((s, p) => s + p.total, 0), pend = list.reduce((s, p) => s + Math.max(0, p.total - num(p.paid)), 0);
  return `<div class="kpis"><div class="kpi"><b>${list.length}</b><span>Purchases</span></div><div class="kpi blue"><b>${inr0(total)}</b><span>Total bought</span></div><div class="kpi red"><b>${inr0(pend)}</b><span>Still to pay vendors</span></div></div>
  <div class="cal-bar"><div class="search">${ICON.search}<input id="ph-q" data-ui="pharm.q" placeholder="Search vendor or invoice" value="${esc(U.q)}"></div><span class="grow" style="flex:1"></span><button class="btn primary" data-act="newpurchase">+ New purchase</button></div>
  <div class="tw"><table class="t"><thead><tr><th>Received</th><th>Purchase no.</th><th>Supplier invoice</th><th>Vendor</th><th class="num">Items</th><th class="num">Total</th><th class="num">Paid</th></tr></thead><tbody>${list.map((p) => `<tr class="row ${p.total - num(p.paid) > 0.5 ? "warn" : ""}" data-act="openpurchase" data-id="${p.id}"><td>${fmtDate(p.date)}</td><td>${esc(p.no)}</td><td>${esc(p.invoiceNo)}</td><td>${esc(p.vendor)}</td><td class="num">${p.items.length}</td><td class="num">${inr0(p.total)}</td><td class="num">${inr0(p.paid)}</td></tr>`).join("") || `<tr><td colspan="7"><div class="empty"><b>No purchases</b></div></td></tr>`}</tbody></table></div>`;
}
ACT.openpurchase = (el) => {
  const p = DB.purchases.find((x) => x.id === el.dataset.id);
  openModal(`<h2>${esc(p.no || "Purchase")}</h2><div class="sub">${esc(p.vendor)} · ${fmtDate(p.date)} · supplier invoice ${esc(p.invoiceNo || "—")}</div>
  <table class="t plain" style="margin-top:10px"><thead><tr><th>Product</th><th>Batch</th><th>Expiry</th><th class="num">Qty</th><th class="num">Unit price</th><th class="num">GST %</th><th class="num">Total</th></tr></thead><tbody>${p.items.map((i) => `<tr><td>${esc(i.name)}</td><td>${esc(i.batchNo)}</td><td>${i.expiry ? fmtDate(i.expiry) : ""}</td><td class="num">${i.qty}</td><td class="num">${inr(i.unitPrice)}</td><td class="num">${i.taxPercent}</td><td class="num">${inr(i.total)}</td></tr>`).join("")}</tbody></table>
  <div class="totals"><div><span>Tax</span><span>${inr(p.tax)}</span></div><div><span>Discount</span><span>${inr(p.discount)}</span></div><div class="big"><span>Total</span><span>${inr(p.total)}</span></div><div><span>Paid</span><span>${inr(p.paid)}</span></div></div>${p.notes ? `<p>${esc(p.notes)}</p>` : ""}<div class="actions"><button class="btn" data-act="close">Close</button></div>`, "wide");
};
ACT.newpurchase = () => {
  const prow = () => `<div class="purow grid3" style="grid-template-columns:2fr 1fr 1fr .7fr 1fr .6fr 40px;gap:8px;align-items:end">${fld({ name: "pn", label: "Product", attrs: 'list="dl-pu"' })}${fld({ name: "pb", label: "Batch" })}${fld({ name: "pe", label: "Expiry", type: "date" })}${fld({ name: "pq", label: "Qty", type: "number" })}${fld({ name: "pp", label: "Unit price", type: "number", attrs: 'step="0.01"' })}${fld({ name: "pt", label: "GST %", type: "number" })}<button type="button" class="btn small ghost" data-rmrow style="margin-bottom:4px">&times;</button></div>`;
  const m = openModal(`<h2>New purchase</h2><form id="np" novalidate><div class="grid3">${fld({ name: "vendorId", label: "Vendor", options: [["", "Choose"], ...DB.vendors.map((v) => [v.id, v.name])], req: 1 })}${fld({ name: "invoiceNo", label: "Supplier invoice no." })}${fld({ name: "date", label: "Received on", type: "date", value: todayKey() })}</div>
  <h4 style="margin:14px 0 0">Items (they are added to stock)</h4><div id="pu-rows">${prow()}</div><button type="button" class="btn small" id="pu-add" style="margin-top:8px">+ Add item</button>
  <div class="grid2">${fld({ name: "paid", label: "Amount paid to vendor (₹)", type: "number", value: 0, attrs: 'step="0.01"' })}${fld({ name: "notes", label: "Notes" })}</div>
  <div class="actions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save purchase</button></div></form><datalist id="dl-pu">${DB.stock.map((s) => `<option value="${esc(s.name)}">`).join("")}</datalist>`, "wide");
  $("#pu-add", m).onclick = () => $("#pu-rows", m).insertAdjacentHTML("beforeend", prow());
  m.addEventListener("click", (e) => { const b = e.target.closest("[data-rmrow]"); if (b && $$(".purow", m).length > 1) b.closest(".purow").remove(); });
  const f = $("#np", m);
  f.onsubmit = async (e) => {
    e.preventDefault(); clearErrs(f); const d = readForm(f); if (!d.vendorId) return setErr(f, "vendorId", "Choose a vendor");
    const items = $$(".purow", f).map((r) => { const g = (n) => $(`[name=${n}]`, r).value.trim(); return { name: g("pn"), batchNo: g("pb"), expiry: g("pe"), qty: num(g("pq")), unitPrice: num(g("pp")), taxPercent: num(g("pt")) }; }).filter((i) => i.name && i.qty > 0);
    if (!items.length) return toast("Add at least one item with a quantity", true);
    const unknown = items.find((i) => !DB.stock.find((s) => s.name.toLowerCase() === i.name.toLowerCase())); if (unknown) return toast(`“${unknown.name}” is not in the catalogue. Add it under Catalogue → Products first.`, true);
    let sub = 0, tax = 0; const out = items.map((i) => { const t = r2(i.qty * i.unitPrice), x = r2((t * i.taxPercent) / 100); sub += t; tax += x; return { ...i, expiry: i.expiry ? fromIst(i.expiry, "12:00") : "", total: r2(t + x) }; });
    let pn; try { pn = await nextNo("purchase"); } catch (er) { return toast("Could not get a purchase number. Check the connection and try again.", true); }
    const rec = { id: uid("pu"), no: "SFV/" + todayKey().slice(2, 4) + "/" + todayKey().slice(5, 7) + "/P/" + pn, invoiceNo: d.invoiceNo, date: fromIst(d.date, "12:00"), vendorId: d.vendorId, vendor: vendorOf(d.vendorId), total: r2(sub + tax), tax: r2(tax), discount: 0, paid: num(d.paid), notes: d.notes, items: out };
    DB.purchases.push(rec);
    for (const i of out) { const s = DB.stock.find((x) => x.name.toLowerCase() === i.name.toLowerCase()); s.batches.push({ id: uid("b"), batchNo: i.batchNo, expiry: i.expiry, qty: i.qty, qtyIn: i.qty, cost: i.unitPrice, price: s.price, mrp: 0, vendorId: d.vendorId, addedOn: rec.date }); }
    save(); closeModal(); toast("Purchase saved and stock updated"); render();
  };
};

function phVendors() {
  const U = UI.pharm, q = U.q.toLowerCase();
  const list = DB.vendors.filter((v) => !q || v.name.toLowerCase().includes(q) || v.owner.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="cal-bar"><div class="search">${ICON.search}<input id="ph-q" data-ui="pharm.q" placeholder="Search vendors" value="${esc(U.q)}"></div><span class="grow" style="flex:1"></span><button class="btn primary" data-act="newvendor">+ New vendor</button></div>
  <div class="tw"><table class="t"><thead><tr><th>Vendor</th><th>Contact</th><th>Phone</th><th>Sales representative</th><th>GSTIN</th><th>Drug licence</th></tr></thead><tbody>${list.map((v) => `<tr class="row" data-act="editvendor" data-id="${v.id}"><td class="wrap"><b class="ink">${esc(v.name)}</b><br><small class="muted">${esc(v.address)}</small></td><td>${esc(v.owner)}</td><td>${esc(v.phone)}</td><td>${esc(v.rep)}${v.repPhone ? "<br><small class='muted'>" + esc(v.repPhone) + "</small>" : ""}</td><td>${esc(v.gstin)}</td><td>${esc(v.licence)}</td></tr>`).join("") || `<tr><td colspan="6"><div class="empty"><b>No vendors</b></div></td></tr>`}</tbody></table></div>`;
}
ACT.newvendor = () => vendorForm({});
ACT.editvendor = (el) => vendorForm({ v: DB.vendors.find((x) => x.id === el.dataset.id) });
function vendorForm({ v }) {
  const x = v || {};
  const m = openModal(`<h2>${v ? "Edit vendor" : "New vendor"}</h2><form id="vf" novalidate>${fld({ name: "name", label: "Vendor name", value: x.name, req: 1 })}${fld({ name: "address", label: "Address", value: x.address })}
  <div class="grid3">${fld({ name: "owner", label: "Contact person", value: x.owner })}${fld({ name: "phone", label: "Phone", value: x.phone })}${fld({ name: "email", label: "Email", value: x.email })}</div>
  <div class="grid2">${fld({ name: "rep", label: "Sales representative", value: x.rep })}${fld({ name: "repPhone", label: "Representative phone", value: x.repPhone })}</div>
  <div class="grid2">${fld({ name: "gstin", label: "GSTIN", value: x.gstin })}${fld({ name: "licence", label: "Drug licence number", value: x.licence })}</div>
  <div class="actions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save vendor</button></div></form>`, "narrow");
  const f = $("#vf", m); f.onsubmit = (e) => { e.preventDefault(); const d = readForm(f); if (!d.name) return setErr(f, "name", "Name is required"); const rec = v || { id: uid("v") }; Object.assign(rec, d); if (!v) DB.vendors.push(rec); save(); closeModal(); render(); };
}

function phRx() {
  const U = UI.pharm, q = U.q.toLowerCase();
  const list = DB.prescriptions.filter((r) => !q || clientName(getClient(r.clientId)).toLowerCase().includes(q) || r.medicines.some((m) => String(m.name).toLowerCase().includes(q))).sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="cal-bar"><div class="search">${ICON.search}<input id="ph-q" data-ui="pharm.q" placeholder="Search client or medicine" value="${esc(U.q)}"></div></div>
  <div class="tw"><table class="t"><thead><tr><th>Date</th><th>Client</th><th>Doctor</th><th>Medicines</th><th>Status</th></tr></thead><tbody>${list.map((r) => `<tr class="row" data-go="#/client/${r.clientId}"><td class="nowrap">${fmtDate(r.date)}</td><td>${esc(clientName(getClient(r.clientId)))}</td><td>${esc(r.doctor)}</td><td class="wrap">${esc(r.medicines.map((m) => [m.name, m.doses, m.frequency, m.duration].filter(Boolean).join(" ")).join("; ")) || '<span class="muted">—</span>'}</td><td><select class="sel" data-rxstatus="${r.id}" style="padding:4px 10px"><option value="pending" ${r.status !== "dispensed" ? "selected" : ""}>Pending</option><option value="dispensed" ${r.status === "dispensed" ? "selected" : ""}>Dispensed</option></select></td></tr>`).join("") || `<tr><td colspan="5"><div class="empty"><b>No prescriptions</b></div></td></tr>`}</tbody></table></div>`;
}
document.addEventListener("change", (e) => { const s = e.target.closest("[data-rxstatus]"); if (s) { const r = DB.prescriptions.find((x) => x.id === s.dataset.rxstatus); r.status = s.value; save(); } });

function phSales() {
  const from = monthStart(todayKey()), by = {};
  const all = revLines().filter((l) => l.kind === "Product");
  const mine = all.filter((l) => l.dk >= from); for (const l of mine) { const b = (by[l.name] = by[l.name] || { qty: 0, amt: 0 }); b.qty += num(l.qty); b.amt += l.amount; }
  const rows = Object.entries(by).sort((a, b) => b[1].amt - a[1].amt);
  const month = r2(mine.reduce((s, l) => s + l.amount, 0)), life = r2(all.reduce((s, l) => s + l.amount, 0));
  return `<div class="kpis"><div class="kpi green"><b>${inr0(month)}</b><span>Product sales this month</span></div><div class="kpi"><b>${inr0(life)}</b><span>Product sales, all time</span></div><div class="kpi"><b>${mine.length}</b><span>Product lines sold this month</span></div></div>
  <div class="card"><h3><span class="grow">Sold this month</span><button class="btn small" data-act="phtorev">Open in Revenue for any period</button></h3>${rows.length ? `<table class="t plain"><thead><tr><th>Product</th><th class="num">Units</th><th class="num">Amount</th></tr></thead><tbody>${rows.map(([n, v]) => `<tr><td>${esc(n)}</td><td class="num">${v.qty}</td><td class="num">${inr0(v.amt)}</td></tr>`).join("")}</tbody></table>` : '<div class="empty"><b>No product sales this month yet</b></div>'}</div>`;
}
ACT.phtorev = () => { UI.rev = { preset: "month", ...revPreset("month"), person: "", kind: "Product", item: "", page: 0 }; location.hash = "#/revenue"; };
