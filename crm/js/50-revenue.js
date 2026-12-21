"use strict";
/* ================= revenue: pick a person, treatment, product or service, and a period ================= */
function revPreset(p) {
  const t = todayKey(); let from = t, to = t;
  if (p === "week") { from = weekStart(t); to = addDays(from, 6); }
  else if (p === "month") { from = monthStart(t); const d = new Date(from + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); to = d.toISOString().slice(0, 10); }
  else if (p === "last") { const d = new Date(monthStart(t) + "T00:00:00Z"); d.setUTCDate(0); to = d.toISOString().slice(0, 10); from = monthStart(to); }
  else if (p === "3m") { const d = new Date(monthStart(t) + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 2); from = d.toISOString().slice(0, 10); to = t; }
  else if (p === "year") { const y = ist(new Date().toISOString()); const fy = y.mo >= 3 ? y.y : y.y - 1; from = fy + "-04-01"; to = t; }
  else if (p === "all") { from = "2000-01-01"; to = "2100-01-01"; }
  return { from, to };
}
function revLines() {
  const out = [];
  for (const inv of liveInvoices()) { const k = invCalc(inv); for (const l of k.lines) out.push({ date: inv.date, dk: dateKey(inv.date), invId: inv.id, invNo: inv.no, clientId: inv.clientId, kind: l.kind, name: l.name, qty: l.qty, amount: l.total, tax: l.tax }); }
  return out;
}
function pageRevenue() {
  if (!UI.rev) UI.rev = { preset: "month", ...revPreset("month"), person: "", kind: "", item: "", page: 0 };
  const U = UI.rev, all = revLines();
  const personId = U.person ? U.person.split(":")[1] : "";
  const inPeriod = all.filter((l) => l.dk >= U.from && l.dk <= U.to && (!personId || l.clientId === personId));
  const lines = inPeriod.filter((l) => (!U.kind || l.kind === U.kind) && (!U.item || l.name === U.item));
  const itemNames = [...new Set(all.filter((l) => !U.kind || l.kind === U.kind).map((l) => l.name))].filter(Boolean).sort();
  const billed = r2(lines.reduce((s, l) => s + l.amount, 0)), tax = r2(lines.reduce((s, l) => s + l.tax, 0)), qty = lines.reduce((s, l) => s + num(l.qty), 0);
  const received = r2(DB.payments.filter((p) => p.status === "success" && dateKey(p.date) >= U.from && dateKey(p.date) <= U.to && (!personId || p.clientId === personId)).reduce((s, p) => s + num(p.amount), 0));
  const grp = (f) => { const m = {}; for (const l of lines) { const k = f(l) || "Other"; m[k] = (m[k] || 0) + l.amount; } return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const top = (kind) => { const m = {}; for (const l of lines) if (l.kind === kind) { const o = (m[l.name || "Other"] ||= { amt: 0, qty: 0 }); o.amt += l.amount; o.qty += num(l.qty); } return Object.entries(m).sort((a, b) => b[1].amt - a[1].amt).slice(0, 12).map(([n, o]) => [n, o.amt, `${o.qty} sold`]); };
  const bars = (e) => { const mx = Math.max(1, ...e.map((x) => x[1])); return e.map(([l, v, n]) => `<div class="hbar"><span title="${esc(l)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l)}</span><i style="width:${((v / mx) * 100).toFixed(1)}%"></i><span>${inr0(v)}${n ? `<small class="muted" style="display:block;font-weight:400">${esc(n)}</small>` : ""}</span></div>`).join("") || '<div class="muted">Nothing in this period.</div>'; };
  // Top clients go by money actually received in the period, not by what was billed.
  const payTop = Object.entries(DB.payments.filter((p) => p.status === "success" && !ix().void.has(p.invoiceId) && dateKey(p.date) >= U.from && dateKey(p.date) <= U.to).reduce((m, p) => { const n = clientName(getClient(p.clientId)); if (n) m[n] = (m[n] || 0) + num(p.amount); return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const sorted = lines.slice().sort((a, b) => b.date.localeCompare(a.date));
  const per = 40; U.page = Math.min(U.page, Math.max(0, Math.ceil(sorted.length / per) - 1));
  const who = personId ? clientName(getClient(personId)) : "";
  const filtered = U.kind || U.item;
  return `
  <div class="pagehead"><h1>Revenue</h1><span class="sub">Choose who, what and when. The numbers below follow your choices.</span></div>
  <div class="card"><div class="grid4" style="align-items:end">
    ${pickerHtml("revperson", { value: U.person, label: "Person (leave empty for everyone)", req: false })}
    ${fld({ name: "revkind", label: "What", value: U.kind, options: [["", "Everything"], ["Procedure", "Treatments"], ["Product", "Product sales"], ["Consultation", "Consultations (services)"], ["Package", "Packages"], ["Other", "Other"]], attrs: 'data-ui="rev.kind"' })}
    ${fld({ name: "revitem", label: "Specific item", value: U.item, options: [["", "Any"], ...itemNames], attrs: 'data-ui="rev.item"' })}
    <div class="field"><label>Period</label><select data-ui="rev.preset">${[["today", "Today"], ["week", "This week"], ["month", "This month"], ["last", "Last month"], ["3m", "Last 3 months"], ["year", "This financial year"], ["all", "All time"], ["custom", "Custom dates"]].map(([k, l]) => `<option value="${k}" ${U.preset === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
  </div>
  <div style="display:flex;gap:12px;align-items:center;margin-top:12px;flex-wrap:wrap"><span class="muted">From</span>${dpHtml("rev.from", U.from.startsWith("2000") ? "" : U.from, "Start date", true)}<span class="muted">to</span>${dpHtml("rev.to", U.to.startsWith("2100") ? "" : U.to, "End date", true)}<span class="grow" style="flex:1"></span><button class="btn small" data-act="revcsv">Download CSV</button><button class="btn small ghost" data-act="revreset">Clear choices</button></div></div>
  <div class="kpis"><div class="kpi blue"><b>${inr0(billed)}</b><span>Billed${who ? " to " + esc(who) : ""}${U.item ? " for " + esc(U.item) : U.kind ? " for " + esc(title(U.kind)) : ""}</span></div><div class="kpi"><b>${inr0(tax)}</b><span>GST included in this</span></div><div class="kpi orange"><b>${qty}</b><span>Items sold</span></div><div class="kpi green"><b>${inr0(received)}</b><span>Payments received in this period${filtered ? " (all items)" : ""}</span></div></div>
  <div class="cols2">${!U.kind || U.kind === "Procedure" ? `<div class="card"><h3>Top procedures</h3>${bars(top("Procedure"))}</div>` : ""}${!U.kind || U.kind === "Product" ? `<div class="card"><h3>Top products</h3>${bars(top("Product"))}</div>` : ""}${U.kind && !["Procedure", "Product"].includes(U.kind) ? `<div class="card"><h3>By item</h3>${bars(grp((l) => l.name).slice(0, 12))}</div>` : ""}</div>
  <div class="cols2"><div class="card"><h3>By type</h3>${bars(grp((l) => title(l.kind)))}${!U.person ? `<h3 style="margin-top:18px">Top clients, by payments received</h3>${bars(payTop)}` : ""}</div></div>
  <div class="card"><h3>Every item in this selection (${sorted.length})</h3><div class="tw"><table class="t"><thead><tr><th>Date</th><th>Invoice</th><th>Client</th><th>Type</th><th>Item</th><th class="num">Qty</th><th class="num">Amount</th></tr></thead><tbody>
  ${sorted.slice(U.page * per, (U.page + 1) * per).map((l) => `<tr class="row" data-go="#/invoice/${l.invId}"><td class="nowrap">${fmtDate(l.date)}</td><td>${esc(l.invNo)}</td><td>${esc(clientName(getClient(l.clientId)))}</td><td>${esc(title(l.kind))}</td><td class="wrap">${esc(l.name)}</td><td class="num">${l.qty}</td><td class="num">${inr0(l.amount)}</td></tr>`).join("") || `<tr><td colspan="7"><div class="empty"><b>Nothing in this selection</b>Try a wider period or clear a choice.</div></td></tr>`}
  </tbody></table></div>${pager(sorted.length, U.page, per, "rev")}</div>`;
}
document.addEventListener("pickchange", (e) => { const p = e.target.closest('[data-pick="revperson"]'); if (!p) return; const v = $("[name=revperson]", p).value; if (v || !$("[data-pickin]", p).value) { UI.rev.person = v; UI.rev.page = 0; render(); } });
ACT.revreset = () => { UI.rev = null; render(); };
ACT.revcsv = () => { const U = UI.rev; const pid = U.person ? U.person.split(":")[1] : ""; const rows = revLines().filter((l) => l.dk >= U.from && l.dk <= U.to && (!pid || l.clientId === pid) && (!U.kind || l.kind === U.kind) && (!U.item || l.name === U.item)).sort((a, b) => b.date.localeCompare(a.date)); csvDownload("revenue.csv", ["Date", "Invoice", "Client", "Type", "Item", "Qty", "Amount"], rows.map((l) => [fmtDate(l.date), l.invNo, clientName(getClient(l.clientId)), l.kind, l.name, l.qty, l.amount])); };
