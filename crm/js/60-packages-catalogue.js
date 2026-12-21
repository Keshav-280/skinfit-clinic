"use strict";
/* ================= packages ================= */
function pkProgress(p) { const total = p.items.reduce((s, i) => s + num(i.total), 0), used = p.items.reduce((s, i) => s + num(i.used), 0); return { total, used, left: total - used, pct: total ? (used / total) * 100 : 0 }; }
function clientPackagesHtml(list) {
  return list.map((p) => { const g = pkProgress(p), exp = p.expiresOn && p.expiresOn < new Date().toISOString().slice(0, 10) && g.left > 0;
    return `<div style="border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:10px"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b class="ink">${esc(p.name)}</b><span><span class="tag ${g.left === 0 ? "good" : exp ? "bad" : "info"}">${g.left === 0 ? "Completed" : exp ? "Expired" : g.left + " sessions left"}</span> <button class="btn small ghost" data-act="pkopen" data-id="${p.id}">Details</button></span></div>
    <div class="sub">Bought ${fmtKey(p.soldOn)}${p.expiresOn ? " · valid till " + fmtKey(p.expiresOn) : ""} · ${inr0(p.price)}</div><div class="bar" style="margin:8px 0"><i style="width:${g.pct}%"></i></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">${p.items.map((i, n) => `<button class="btn small ${num(i.used) >= num(i.total) ? "ghost" : ""}" data-act="pkuse" data-id="${p.id}" data-n="${n}" ${num(i.used) >= num(i.total) ? "disabled" : ""}>${esc(i.name)} ${i.used}/${i.total} · use one</button>`).join("")}</div></div>`; }).join("");
}
function pagePackages() {
  const U = UI.pk;
  const sold = DB.clientPackages.slice().sort((a, b) => b.soldOn.localeCompare(a.soldOn));
  return `
  <div class="pagehead"><h1>Packages</h1><span class="sub">Sell a bundle of sessions and track how many are used.</span><span class="grow"></span>${seg("pktab", [["sold", "Sold to clients", "users"], ["templates", "Package templates", "box"]], U.tab, "pktab")}${U.tab === "templates" ? `<button class="btn primary" data-act="newpkg">+ New package</button>` : `<button class="btn primary" data-act="sellpackage">+ Sell a package</button>`}</div>
  ${U.tab === "sold" ? (sold.length ? `<div class="tw"><table class="t"><thead><tr><th>Client</th><th>Package</th><th>Bought</th><th>Valid till</th><th>Sessions used</th><th class="num">Price</th></tr></thead><tbody>${sold.map((p) => { const g = pkProgress(p); return `<tr class="row" data-act="pkopen" data-id="${p.id}"><td>${esc(clientName(getClient(p.clientId)))}</td><td>${esc(p.name)}</td><td>${fmtKey(p.soldOn)}</td><td>${p.expiresOn ? fmtKey(p.expiresOn) : "—"}</td><td style="min-width:170px">${g.used} of ${g.total}<div class="bar" style="margin-top:4px"><i style="width:${g.pct}%"></i></div></td><td class="num">${inr0(p.price)}</td></tr>`; }).join("")}</tbody></table></div>` : `<div class="empty"><b>No packages sold yet</b>Cliniceo had no packages set up. Create a package template, then sell it to a client.</div>`)
  : (DB.packages.length ? `<div class="tw"><table class="t"><thead><tr><th>Package</th><th>Includes</th><th>Valid for</th><th class="num">Price</th><th>Status</th></tr></thead><tbody>${DB.packages.map((p) => `<tr class="row" data-act="editpkg" data-id="${p.id}"><td>${esc(p.name)}</td><td class="wrap">${esc(p.items.map((i) => i.sessions + " × " + i.name).join(", "))}</td><td>${p.validityDays ? p.validityDays + " days" : "No limit"}</td><td class="num">${inr0(p.price)}</td><td><span class="tag ${p.status === "inactive" ? "bad" : "good"}">${p.status === "inactive" ? "Inactive" : "Active"}</span></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty"><b>No package templates yet</b>Click “New package” to create one, for example “Laser hair reduction, 6 sessions”.</div>`)}`;
}
ACT.pktab = (el) => { UI.pk.tab = el.dataset.v; render(); };
ACT.newpkg = () => pkgForm({});
ACT.editpkg = (el) => pkgForm({ pkg: DB.packages.find((p) => p.id === el.dataset.id) });
function pkgForm({ pkg }) {
  const p = pkg || { items: [{ name: "", sessions: 1 }] };
  const m = openModal(`<h2>${pkg ? "Edit package" : "New package"}</h2><form id="pg" novalidate>${fld({ name: "name", label: "Package name", value: p.name, req: 1 })}
  <div class="grid4">${fld({ name: "price", label: "Price (₹)", type: "number", value: p.price, req: 1, attrs: 'step="0.01"' })}${fld({ name: "taxPercent", label: "GST %", value: p.taxPercent || 0, options: [0, 5, 12, 18] })}${fld({ name: "validityDays", label: "Valid for (days, 0 = no limit)", type: "number", value: p.validityDays || 0 })}${fld({ name: "status", label: "Status", value: p.status || "active", options: [["active", "Active"], ["inactive", "Inactive"]] })}</div>
  <h4 style="margin:16px 0 0">What is included</h4><div id="pg-items">${p.items.map((i) => pkgItemRow(i)).join("")}</div><button type="button" class="btn small" id="pg-add" style="margin-top:10px">+ Add a treatment</button>
  <div class="actions">${pkg ? `<button type="button" class="btn danger" id="pg-del" style="margin-right:auto">Delete</button>` : ""}<button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save package</button></div></form><datalist id="dl-pg">${DB.procedures.map((x) => `<option value="${esc(x.name)}">`).join("")}</datalist>`, "wide");
  const f = $("#pg", m);
  $("#pg-add", m).onclick = () => $("#pg-items", m).insertAdjacentHTML("beforeend", pkgItemRow({ name: "", sessions: 1 }));
  m.addEventListener("click", (e) => { const b = e.target.closest("[data-rmrow]"); if (b) b.closest(".pgrow").remove(); });
  if (pkg) $("#pg-del", m).onclick = () => confirmBox("Delete this package template? Packages already sold stay.", () => { DB.packages = DB.packages.filter((x) => x.id !== pkg.id); save(); closeModal(); render(); });
  f.onsubmit = (e) => {
    e.preventDefault(); clearErrs(f); const d = readForm(f); const items = $$(".pgrow", f).map((r) => ({ name: $("[data-pn]", r).value.trim(), sessions: num($("[data-ps]", r).value) })).filter((i) => i.name && i.sessions > 0);
    if (!d.name) return setErr(f, "name", "Give the package a name"); if (num(d.price) <= 0) return setErr(f, "price", "Enter the price"); if (!items.length) return toast("Add at least one treatment with sessions", true);
    const rec = pkg || { id: uid("pk") }; Object.assign(rec, { name: d.name, price: num(d.price), taxPercent: num(d.taxPercent), validityDays: num(d.validityDays), status: d.status, items }); if (!pkg) DB.packages.push(rec);
    save(); closeModal(); render();
  };
}
const pkgItemRow = (i) => `<div class="pgrow grid3" style="grid-template-columns:1fr 130px 44px;align-items:end"><div class="field"><label>Treatment</label><input data-pn list="dl-pg" value="${esc(i.name)}"></div><div class="field"><label>Sessions</label><input data-ps type="number" min="1" value="${i.sessions}"></div><button type="button" class="btn small ghost" data-rmrow style="margin-bottom:4px">&times;</button></div>`;

ACT.sellpackage = (el) => {
  const active = DB.packages.filter((p) => p.status !== "inactive"); if (!active.length) { UI.pk.tab = "templates"; location.hash = "#/packages"; toast("Create a package template first."); return render(); }
  const cid = el && el.dataset ? el.dataset.client : "";
  const m = openModal(`<h2>Sell a package</h2><form id="sp" novalidate>${pickerHtml("client", { value: cid ? "c:" + cid : "", label: "Client" })}${fld({ name: "pkg", label: "Package", value: active[0].id, options: active.map((p) => [p.id, p.name + " · " + inr0(p.price)]) })}
  <div class="grid3">${fld({ name: "price", label: "Price (₹)", type: "number", value: active[0].price, attrs: 'step="0.01"' })}${fld({ name: "soldOn", label: "Date", type: "date", value: todayKey() })}${fld({ name: "inv", label: "Invoice", options: [["yes", "Create an invoice now"], ["no", "No invoice"]] })}</div>
  <div class="actions"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Sell package</button></div></form>`, "narrow");
  const f = $("#sp", m); f.pkg.onchange = () => { f.price.value = DB.packages.find((p) => p.id === f.pkg.value).price; };
  f.onsubmit = (e) => {
    e.preventDefault(); clearErrs(f); const d = readForm(f); if (!d.client) return setErr(f, "client", "Choose a client from the list");
    const t = DB.packages.find((p) => p.id === d.pkg), rec = { id: uid("cp"), clientId: d.client.split(":")[1], packageId: t.id, name: t.name, soldOn: d.soldOn, expiresOn: t.validityDays ? addDays(d.soldOn, t.validityDays) : "", price: num(d.price), items: t.items.map((i) => ({ name: i.name, total: i.sessions, used: 0 })), log: [] };
    DB.clientPackages.push(rec); save(); closeModal();
    if (d.inv === "yes") { ACT.newinvoice({ dataset: { id: rec.clientId } }); EDIT.inv.items = [{ kind: "Package", name: t.name, refId: t.id, qty: 1, rate: num(d.price), discountType: "amount", discountValue: 0, taxPercent: t.taxPercent || 0 }]; render(); toast("Package sold. Check the invoice and save it."); }
    else { toast("Package sold"); render(); }
  };
};
ACT.pkuse = (el, ev) => { ev.stopPropagation(); const p = DB.clientPackages.find((x) => x.id === el.dataset.id), it = p.items[+el.dataset.n]; if (num(it.used) >= num(it.total)) return; it.used = num(it.used) + 1; p.log.push({ date: new Date().toISOString(), item: it.name }); save(); toast("Session used: " + it.name + " (" + (it.total - it.used) + " left)"); render(); };
ACT.pkopen = (el, ev) => {
  if (ev) ev.stopPropagation(); const p = DB.clientPackages.find((x) => x.id === el.dataset.id); if (!p) return;
  const m = openModal(`<h2>${esc(p.name)}</h2><div class="sub">${esc(clientName(getClient(p.clientId)))} · bought ${fmtKey(p.soldOn)}${p.expiresOn ? " · valid till " + fmtKey(p.expiresOn) : ""} · ${inr0(p.price)}</div>
  <table class="t plain" style="margin-top:12px"><thead><tr><th>Treatment</th><th class="num">Total</th><th class="num">Used</th><th class="num">Left</th><th></th></tr></thead><tbody>${p.items.map((i, n) => `<tr><td>${esc(i.name)}</td><td class="num">${i.total}</td><td class="num">${i.used}</td><td class="num"><b>${i.total - i.used}</b></td><td><button class="btn small" data-act="pkuse2" data-id="${p.id}" data-n="${n}" ${i.used >= i.total ? "disabled" : ""}>Use one</button> <button class="btn small ghost" data-act="pkundo" data-id="${p.id}" data-n="${n}" ${i.used <= 0 ? "disabled" : ""}>Undo one</button></td></tr>`).join("")}</tbody></table>
  <h4 style="margin:16px 0 6px">History</h4>${p.log.length ? p.log.slice().reverse().map((l) => `<div>${fmtDT(l.date)} · ${esc(l.item)}</div>`).join("") : '<div class="muted">No sessions used yet.</div>'}
  <div class="actions"><button class="btn danger" data-act="pkdel" data-id="${p.id}" style="margin-right:auto">Delete</button><button class="btn" data-act="close">Close</button></div>`, "narrow");
};
ACT.pkuse2 = (el) => { const p = DB.clientPackages.find((x) => x.id === el.dataset.id), it = p.items[+el.dataset.n]; if (it.used < it.total) { it.used++; p.log.push({ date: new Date().toISOString(), item: it.name }); save(); } ACT.pkopen({ dataset: { id: p.id } }); render(); };
ACT.pkundo = (el) => { const p = DB.clientPackages.find((x) => x.id === el.dataset.id), it = p.items[+el.dataset.n]; if (it.used > 0) { it.used--; const i = p.log.map((l) => l.item).lastIndexOf(it.name); if (i >= 0) p.log.splice(i, 1); save(); } ACT.pkopen({ dataset: { id: p.id } }); render(); };
ACT.pkdel = (el) => confirmBox("Delete this sold package?", () => { DB.clientPackages = DB.clientPackages.filter((x) => x.id !== el.dataset.id); save(); closeModal(); render(); });

/* ================= catalogue: all procedures and products ================= */
function pageCatalogue() {
  const U = UI.cat, q = U.q.toLowerCase(), proc = U.tab === "procedures";
  const list = (proc ? DB.procedures : DB.products).filter((x) => !q || x.name.toLowerCase().includes(q) || String(x.code || x.category || "").toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  const per = 40; U.page = Math.min(U.page, Math.max(0, Math.ceil(list.length / per) - 1));
  const stockOf = (p) => { const s = DB.stock.find((x) => x.id === p.id); return s ? s.batches.reduce((t, b) => t + b.qty, 0) : null; };
  return `
  <div class="pagehead"><h1>Catalogue</h1><span class="sub">Everything the clinic sells. Items here appear when you make an invoice.</span><span class="grow"></span>${seg("cattab", [["procedures", "Procedures (" + DB.procedures.length + ")", "list"], ["products", "Products (" + DB.products.length + ")", "box"]], proc ? "procedures" : "products", "cattab")}<button class="btn primary" data-act="newcat">+ New ${proc ? "procedure" : "product"}</button></div>
  <div class="cal-bar"><div class="search">${ICON.search}<input id="ct-q" data-ui="cat.q" placeholder="Search by name or code" value="${esc(U.q)}"></div></div>
  <div class="tw"><table class="t"><thead><tr><th>Name</th>${proc ? "<th>Code</th>" : "<th>Category</th><th>Unit</th>"}<th class="num">Price</th><th class="num">GST %</th>${proc ? '<th class="num">Sessions</th>' : '<th class="num">In stock</th>'}<th>Status</th></tr></thead><tbody>
  ${list.slice(U.page * per, (U.page + 1) * per).map((x) => { const st = proc ? null : stockOf(x); return `<tr class="row" data-act="editcat" data-id="${x.id}"><td class="wrap">${esc(x.name)}</td>${proc ? `<td>${esc(x.code)}</td>` : `<td>${esc(title(x.category))}</td><td>${esc(x.unit)}</td>`}<td class="num">${inr(x.price)}</td><td class="num">${x.taxPercent}</td>${proc ? `<td class="num">${x.sessions}</td>` : `<td class="num">${st === null ? "—" : st}</td>`}<td><span class="tag ${x.status === "inactive" ? "bad" : "good"}">${x.status === "inactive" ? "Inactive" : "Active"}</span></td></tr>`; }).join("") || `<tr><td colspan="7"><div class="empty"><b>Nothing found</b></div></td></tr>`}
  </tbody></table></div>${pager(list.length, U.page, per, "cat")}`;
}
ACT.cattab = (el) => { UI.cat.tab = el.dataset.v; UI.cat.page = 0; render(); };
ACT.newcat = () => catForm({});
ACT.editcat = (el) => { const proc = UI.cat.tab === "procedures"; catForm({ item: (proc ? DB.procedures : DB.products).find((x) => x.id === el.dataset.id) }); };
function catForm({ item }) {
  const proc = UI.cat.tab === "procedures", x = item || {};
  const m = openModal(`<h2>${item ? "Edit" : "New"} ${proc ? "procedure" : "product"}</h2><form id="ct" novalidate>${fld({ name: "name", label: "Name", value: x.name, req: 1 })}
  <div class="grid3">${proc ? fld({ name: "code", label: "Code", value: x.code }) : fld({ name: "category", label: "Category", value: x.category, attrs: 'list="dl-cat"' })}${fld({ name: "price", label: "Price (₹)", type: "number", value: x.price ?? "", req: 1, attrs: 'step="0.01"' })}${fld({ name: "taxPercent", label: "GST %", value: x.taxPercent ?? 0, options: [0, 5, 12, 18, 28] })}</div>
  <div class="grid3">${proc ? fld({ name: "sessions", label: "Sessions in a course", type: "number", value: x.sessions || 1 }) : fld({ name: "unit", label: "Unit (box, bottle…)", value: x.unit })}${proc ? "" : fld({ name: "hsn", label: "HSN code", value: x.hsn })}${proc ? "" : fld({ name: "threshold", label: "Reorder level", type: "number", value: (DB.stock.find((s) => s.id === x.id) || {}).threshold || 0 })}${fld({ name: "status", label: "Status", value: x.status || "active", options: [["active", "Active"], ["inactive", "Inactive"]] })}</div>
  <div class="actions">${item ? `<button type="button" class="btn danger" id="ct-del" style="margin-right:auto">Delete</button>` : ""}<button type="button" class="btn" data-act="close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form><datalist id="dl-cat"><option value="medicine"><option value="skin care"><option value="consumable"></datalist>`, "narrow");
  const f = $("#ct", m);
  if (item) $("#ct-del", m).onclick = () => {
    const stockLeft = proc ? 0 : (() => { const s = DB.stock.find((y) => y.id === item.id); return s ? s.batches.reduce((t, b) => t + num(b.qty), 0) : 0; })();
    confirmBox(`Delete ${item.name}? Invoices already made keep it. To only hide it from new invoices, set Status to Inactive instead.${stockLeft > 0 ? ` It still has ${stockLeft} in stock, which will be removed too.` : ""}`, () => {
      if (proc) DB.procedures = DB.procedures.filter((y) => y.id !== item.id); else { DB.products = DB.products.filter((y) => y.id !== item.id); DB.stock = DB.stock.filter((y) => y.id !== item.id); }
      save(); closeModal(); toast("Deleted"); render();
    });
  };
  f.onsubmit = (e) => {
    e.preventDefault(); clearErrs(f); const d = readForm(f); if (!d.name) return setErr(f, "name", "Name is required"); if (d.price === "" || num(d.price) < 0) return setErr(f, "price", "Enter the price");
    if (proc) { const rec = item || { id: uid("pr") }; Object.assign(rec, { name: d.name, code: d.code, price: num(d.price), taxPercent: num(d.taxPercent), sessions: num(d.sessions) || 1, status: d.status }); if (!item) DB.procedures.push(rec); }
    else {
      const rec = item || { id: uid("pd") }; Object.assign(rec, { name: d.name, category: d.category, unit: d.unit, price: num(d.price), taxPercent: num(d.taxPercent), hsn: d.hsn, status: d.status }); if (!item) DB.products.push(rec);
      let s = DB.stock.find((y) => y.id === rec.id); if (!s) { s = { id: rec.id, productId: rec.id, batches: [] }; DB.stock.push(s); }
      Object.assign(s, { name: rec.name, category: rec.category, unit: rec.unit, hsn: rec.hsn, taxPercent: rec.taxPercent, threshold: num(d.threshold), price: rec.price, status: rec.status });
    }
    save(); closeModal(); toast("Saved"); render();
  };
}
