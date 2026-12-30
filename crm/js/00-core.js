"use strict";
/* ================= small helpers ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = (p = "x") => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = (v) => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const inr = (n) => "₹" + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const inr0 = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const clone = (o) => JSON.parse(JSON.stringify(o));
const title = (s) => String(s || "").replace(/[-_]/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
const initials = (n) => String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
const digits = (s) => String(s || "").replace(/\D/g, "");
const phone10 = (s) => digits(s).slice(-10);
const ICON = {
  search: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
};

/* ---- dates: the clinic works in IST (UTC+5:30) ---- */
const IST = 330 * 60000;
function ist(iso) { const d = new Date(new Date(iso).getTime() + IST); return isNaN(d) ? null : { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), dow: d.getUTCDay(), key: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; }
const todayKey = () => new Date(Date.now() + IST).toISOString().slice(0, 10);
const dateKey = (iso) => (iso ? (ist(iso) || {}).key || "" : "");
function fromIst(dateStr, timeStr = "00:00") { const [y, m, d] = dateStr.split("-").map(Number); const [h, mi] = timeStr.split(":").map(Number); return new Date(Date.UTC(y, m - 1, d, h, mi) - IST).toISOString(); }
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function fmtDate(iso) { if (!iso) return ""; const p = ist(iso); return p ? `${String(p.d).padStart(2, "0")} ${MON[p.mo]} ${p.y}` : ""; }
function fmtTime(iso) { if (!iso) return ""; const p = ist(iso); if (!p) return ""; const h = p.h % 12 || 12; return `${h}:${String(p.mi).padStart(2, "0")} ${p.h < 12 ? "AM" : "PM"}`; }
const fmtDT = (iso) => (iso ? fmtDate(iso) + ", " + fmtTime(iso) : "");
const addDays = (key, n) => { const d = new Date(key + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const keyDow = (key) => new Date(key + "T00:00:00Z").getUTCDay();
const weekStart = (key) => addDays(key, -((keyDow(key) + 6) % 7)); // Monday
const monthStart = (key) => key.slice(0, 8) + "01";
const fmtKey = (key) => { const [y, m, d] = key.split("-").map(Number); return `${String(d).padStart(2, "0")} ${MON[m - 1]} ${y}`; };
const fyOf = (iso) => { const p = ist(iso || new Date().toISOString()); const y = p.mo >= 3 ? p.y : p.y - 1; return String(y).slice(2) + "-" + String(y + 1).slice(2); };
const ageOf = (c) => { if (c.dob) { const d = new Date(c.dob); if (!isNaN(d)) return Math.floor((Date.now() - d) / 31557600000); } if (c.yob) return new Date().getFullYear() - +c.yob; return ""; };

/* ================= lookups (rebuilt after each change) ================= */
let IX = null;
function ix() {
  if (IX) return IX;
  const I = { client: new Map(DB.clients.map((c) => [c.id, c])), lead: new Map(DB.leads.map((l) => [l.id, l])), staff: new Map(DB.staff.map((s) => [s.id, s])), inv: new Map(DB.invoices.map((i) => [i.id, i])), paid: new Map(), invByClient: new Map(), apptByClient: new Map(), apptByLead: new Map(), payByInv: new Map() };
  for (const p of DB.payments) if (p.status === "success") { I.paid.set(p.invoiceId, (I.paid.get(p.invoiceId) || 0) + p.amount); }
  for (const p of DB.payments) { if (!I.payByInv.has(p.invoiceId)) I.payByInv.set(p.invoiceId, []); I.payByInv.get(p.invoiceId).push(p); }
  // An invoice whose only payments were cancelled was itself cancelled (made by mistake): it counts as nothing, anywhere.
  I.void = new Set(); for (const [id, ps] of I.payByInv) if (ps.some((p) => p.status === "cancelled") && !ps.some((p) => p.status === "success")) I.void.add(id);
  for (const i of DB.invoices) { if (I.void.has(i.id)) continue; if (!I.invByClient.has(i.clientId)) I.invByClient.set(i.clientId, []); I.invByClient.get(i.clientId).push(i); }
  for (const a of DB.appointments) { const m = a.clientId ? I.apptByClient : I.apptByLead; const k = a.clientId || a.leadId; if (!m.has(k)) m.set(k, []); m.get(k).push(a); }
  IX = I; return I;
}
const liveInvoices = () => DB.invoices.filter((i) => !ix().void.has(i.id));
const clientName = (c) => (c ? [c.firstName, c.lastName].filter(Boolean).join(" ") : "");
const getClient = (id) => ix().client.get(id);
const getLead = (id) => ix().lead.get(id);
const staffName = (id) => (ix().staff.get(id) || {}).name || "";
function personOf(a) { return a.clientId ? getClient(a.clientId) : getLead(a.leadId); }
const personName = (a) => clientName(personOf(a)) || "No client attached";

/* invoice maths: tax is added on top of the amount after discount */
function lineCalc(i) {
  const base = r2(num(i.qty) * num(i.rate));
  const disc = i.discountType === "percent" ? r2((base * num(i.discountValue)) / 100) : Math.min(base, r2(num(i.discountValue)));
  const taxable = r2(base - disc);
  const tax = r2((taxable * num(i.taxPercent)) / 100);
  return { base, disc, taxable, tax, total: r2(taxable + tax) };
}
function invCalc(inv) {
  const lines = inv.items.map((i) => ({ ...i, ...lineCalc(i) }));
  const sub = r2(lines.reduce((s, l) => s + l.base, 0)), disc = r2(lines.reduce((s, l) => s + l.disc, 0)), tax = r2(lines.reduce((s, l) => s + l.tax, 0));
  const exact = r2(sub - disc + tax), total = Math.round(exact); // Cliniceo rounds invoice totals to the nearest rupee
  const paid = r2(ix().paid.get(inv.id) || 0);
  return { lines, sub, disc, tax, round: r2(total - exact), total, paid, due: r2(total - paid) };
}
function invStatus(c) { return c.total <= 0 || c.due <= 0.5 ? "paid" : c.paid > 0 ? "partial" : "unpaid"; }
const INV_TAG = { paid: ["good", "Paid"], partial: ["warn", "Part paid"], unpaid: ["bad", "Unpaid"] };
function clientStats(id) {
  const I = ix(); let billed = 0, paid = 0;
  for (const inv of I.invByClient.get(id) || []) { const c = invCalc(inv); billed += c.total; paid += c.paid; }
  const ap = I.apptByClient.get(id) || [];
  const visits = ap.filter((a) => ["check-in", "engaged", "check-out"].includes(a.status));
  const last = visits.map((a) => a.start).sort().pop() || "";
  const now = new Date().toISOString();
  const next = ap.filter((a) => a.start > now && !["cancelled", "no-show"].includes(a.status)).map((a) => a.start).sort()[0] || "";
  const pend = r2(billed - paid);
  return { billed: r2(billed), paid: r2(paid), pending: Math.abs(pend) < 0.5 ? 0 : pend, visits: visits.length, last, next, appts: ap.length };
}

/* ================= segmented control: grey track, white pill that slides to the chosen option ================= */
const SVG = {
  day: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/><circle cx="12" cy="15.5" r="1.6"/>',
  week: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4M8 14h8M8 17.5h8"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 10h18M3 15h18M9 4v16"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-5.5 6.5-5.5s6.5 1.9 6.5 5.5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.5c2.7 0 4.5 1.4 4.5 4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
  plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  wallet: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H19v14H5.5A2.5 2.5 0 0 1 3 16.5z"/><path d="M19 9h-3.5a2 2 0 0 0 0 4H19"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  box: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  truck: '<path d="M2 6h11v10H2zM13 9h4.5l3.5 3.5V16h-8z"/><circle cx="6.5" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  x: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  note: '<path d="M5 4h14v12l-5 5H5z"/><path d="M14 21v-5h5M8 9h8M8 13h4"/>',
};
/* items: [value, label, icon, extra attributes]; act = name of the click action (reads data-v / data-k) */
function seg(id, items, active, act) {
  return `<div class="seg2" data-seg="${id}" role="tablist"><span class="seg2-ind" aria-hidden="true"></span>${items.map(([v, l, ic, extra]) => `<button type="button" role="tab" aria-selected="${String(v) === String(active)}" class="${String(v) === String(active) ? "on" : ""}" data-act="${act}" data-v="${esc(v)}" data-k="${esc(v)}" ${extra || ""}>${SVG[ic] ? `<svg viewBox="0 0 24 24" aria-hidden="true">${SVG[ic]}</svg>` : ""}<span>${esc(l)}</span></button>`).join("")}</div>`;
}
const SEGPOS = {}; // last place of each pill, so a redrawn control can slide from where it was
function placeSeg(track, animate) {
  const ind = $(".seg2-ind", track), on = $("button.on", track); if (!ind || !on) return;
  track._w = track.offsetWidth;
  const left = on.offsetLeft, right = track.clientWidth - (left + on.offsetWidth), id = track.dataset.seg, prev = SEGPOS[id];
  if (animate && prev && prev.left !== left && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    ind.style.transition = "none"; ind.style.left = prev.left + "px"; ind.style.right = prev.right + "px"; void ind.offsetWidth;
    const ease = "cubic-bezier(.45,0,.2,1)", lead = ".28s " + ease, follow = ".4s " + ease + " .08s";
    ind.style.transition = left > prev.left ? `right ${lead}, left ${follow}` : `left ${lead}, right ${follow}`; // the edge in the direction of travel goes first
  } else ind.style.transition = "none";
  ind.style.left = left + "px"; ind.style.right = right + "px"; SEGPOS[id] = { left, right };
}
/* a control re-measures itself when its size changes (the font loading, the window resizing) */
const SEGRO = new ResizeObserver((entries) => entries.forEach((e) => { if (e.target._w !== e.target.offsetWidth) placeSeg(e.target, false); })); // ignore the first call every observer makes, it would cancel the slide
function placeSegs(animate) { SEGRO.disconnect(); $$(".seg2").forEach((t) => { placeSeg(t, animate); SEGRO.observe(t); }); }
window.addEventListener("resize", () => placeSegs(false));
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => placeSegs(false));

/* ================= appointment statuses (colours as in Cliniceo) ================= */
const STATUSES = [["scheduled", "Scheduled"], ["confirmed", "Confirmed"], ["check-in", "Check-in"], ["engaged", "Engaged"], ["check-out", "Check-out"], ["no-show", "No show"], ["cancelled", "Cancelled"]];
const STATUS_LABEL = Object.fromEntries(STATUSES);
const STATUS_COLOR = { scheduled: "#5B66A1", confirmed: "#242A5F", "check-in": "#DF9DA4", engaged: "#D4A03F", "check-out": "#4E9B72", "no-show": "#A8AECD", cancelled: "#DCCFC0" }; // brand colours only
const FLOW = ["scheduled", "confirmed", "check-in", "engaged", "check-out"];
const TYPE_COLOR = { Consultation: "#F0EAE2", Counselling: "#E4E6F0", Procedure: "#EFCCCE" }; // brand colours only
/* "Appointment for" is the procedure (procedure visits) or the concern the person booked for (consultations) */
const CONCERNS = ["Acne", "Acne marks / scars", "Pigmentation / dark spots", "Dark circles", "Wrinkles / fine lines", "Skin tightening / sagging", "Open pores", "Dull skin / glow", "Sun damage / tan", "Hair fall", "Hair removal", "Dandruff", "Skin allergy / rash", "Other"];
const forHtml = (a) => (a.for ? esc(a.for) : '<span class="muted">Not recorded</span>');
const stTag = (s) => `<span class="st st-${s}">${esc(STATUS_LABEL[s] || s)}</span>`;

/* ================= UI plumbing ================= */
const ACT = {}; // click actions: data-act="name"
const UI = { appt: { view: "calendar", cal: "day", date: null, staffs: [], types: [], statuses: [], q: "", from: "", to: "", page: 0 }, clients: { q: "", filter: "", sort: "created", dir: -1, page: 0 }, bill: { q: "", status: "", from: "", to: "", page: 0 }, leads: { q: "", source: "" }, today: { date: "" }, rev: null, cat: { tab: "procedures", q: "", page: 0 }, pharm: { tab: "stock", flag: "", q: "", page: 0, open: {} }, pk: { tab: "sold" }, emp: { preset: "month" } };
function toast(msg, err) { const t = document.createElement("div"); t.className = "toast" + (err ? " err" : ""); t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), err ? 4200 : 2400); }
let modalEl = null;
function openModal(html, cls = "") {
  closeModal();
  modalEl = document.createElement("div"); modalEl.className = "veil";
  modalEl.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  modalEl.addEventListener("mousedown", (e) => { if (e.target === modalEl) modalEl._down = true; });
  modalEl.addEventListener("mouseup", (e) => { if (e.target === modalEl && modalEl._down) closeModal(); modalEl._down = false; });
  document.body.appendChild(modalEl);
  placeSegs(false); // any sliding option control inside the pop-up
  const f = $("input:not([type=hidden]),select", modalEl); if (f) f.focus();
  return modalEl.firstElementChild;
}
function closeModal() { if (modalEl) { modalEl.remove(); modalEl = null; } }
function confirmBox(msg, onYes, yes = "Delete") {
  const m = openModal(`<h2>${esc(msg)}</h2><div class="actions"><button class="btn" data-act="close">Cancel</button><button class="btn danger" id="cf-yes">${esc(yes)}</button></div>`, "narrow");
  $("#cf-yes", m).onclick = () => { closeModal(); onYes(); };
}
ACT.close = () => closeModal();

/* 12-hour time picker: three drop-downs (hour, minutes, AM/PM) that keep a 24-hour HH:MM value in a hidden box */
function t12Html(name, value, attrs = "") {
  const [H, M] = String(value || "10:00").split(":").map(Number), h = H % 12 || 12, pm = H >= 12;
  const mins = [...new Set([...Array(12)].map((_, i) => i * 5).concat([M]))].sort((a, b) => a - b);
  return `<span class="t12"><select data-th aria-label="Hour">${[...Array(12)].map((_, i) => `<option value="${i + 1}" ${i + 1 === h ? "selected" : ""}>${i + 1}</option>`).join("")}</select><b>:</b><select data-tm aria-label="Minutes">${mins.map((m) => `<option value="${m}" ${m === M ? "selected" : ""}>${String(m).padStart(2, "0")}</option>`).join("")}</select><select data-tp aria-label="AM or PM"><option ${pm ? "" : "selected"}>AM</option><option ${pm ? "selected" : ""}>PM</option></select><input type="hidden" ${name ? `name="${name}"` : ""} value="${String(H).padStart(2, "0")}:${String(M).padStart(2, "0")}" ${attrs}></span>`;
}
function t12Set(hidden, value) { const g = hidden.closest(".t12"), [H, M] = value.split(":").map(Number); hidden.value = value; $("[data-th]", g).value = H % 12 || 12; $("[data-tm]", g).value = M; $("[data-tp]", g).value = H >= 12 ? "PM" : "AM"; }
function t12Disable(root, off) { $$(".t12", root).forEach((g) => { $$("select,input", g).forEach((x) => (x.disabled = off)); }); }
document.addEventListener("change", (e) => {
  const g = e.target.closest(".t12"); if (!g || !e.target.matches("select")) return;
  let h = +$("[data-th]", g).value % 12; if ($("[data-tp]", g).value === "PM") h += 12;
  const hidden = $("input[type=hidden]", g); hidden.value = String(h).padStart(2, "0") + ":" + String(+$("[data-tm]", g).value).padStart(2, "0");
  hidden.dispatchEvent(new Event("input", { bubbles: true })); hidden.dispatchEvent(new Event("change", { bubbles: true }));
});

/* form builders */
function fld(o) {
  const { name, label, type = "text", value = "", req, options, cls = "", attrs = "", hint } = o;
  const v = value ?? "";
  let inner;
  if (type === "time12") inner = t12Html(name, v, attrs);
  else if (options) {
    inner = `<select name="${name}" ${attrs}>${options.map((x) => { const [val, lab] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(val)}" ${String(val) === String(v) ? "selected" : ""}>${esc(lab)}</option>`; }).join("")}</select>`;
  } else if (type === "textarea") inner = `<textarea name="${name}" ${attrs}>${esc(v)}</textarea>`;
  else inner = `<input name="${name}" type="${type}" value="${esc(v)}" ${attrs}>`;
  return `<div class="field ${req ? "req" : ""} ${cls}" data-f="${name}"><label>${esc(label)}</label>${inner}${hint ? `<div class="msg" style="color:var(--mute)">${esc(hint)}</div>` : ""}</div>`;
}
function readForm(root) {
  const o = {};
  $$("[name]", root).forEach((e) => { o[e.name] = e.type === "checkbox" ? e.checked : e.value.trim(); });
  return o;
}
function setErr(root, name, msg) {
  const f = $(`[data-f="${name}"]`, root); if (!f) return;
  f.classList.add("err"); let m = $(".msg", f); if (!m) { m = document.createElement("div"); m.className = "msg"; f.appendChild(m); } m.style.color = ""; m.textContent = msg;
}
function clearErrs(root) { $$(".field.err", root).forEach((f) => { f.classList.remove("err"); const m = $(".msg", f); if (m && !m.dataset.keep) m.remove(); }); }

/* person picker: type to search clients (and leads when asked) */
function pickerHtml(id, { leads = false, value = "", label = "Person", req = true } = {}) {
  let shown = "";
  if (value) { const [k, i] = value.split(":"); shown = clientName(k === "c" ? getClient(i) : getLead(i)); }
  return `<div class="field pick ${req ? "req" : ""}" data-pick="${id}" data-leads="${leads ? 1 : 0}"><label>${esc(label)}</label><input type="text" autocomplete="off" placeholder="Type a name, phone or ID" value="${esc(shown)}" data-pickin><input type="hidden" name="${id}" value="${esc(value)}"><div class="list hidden"></div></div>`;
}
function searchPeople(q, leads) {
  q = q.trim().toLowerCase(); if (!q) return [];
  const qd = digits(q);
  const hit = (p) => clientName(p).toLowerCase().includes(q) || (qd.length > 2 && digits(p.phone).includes(qd)) || String(p.no || "").toLowerCase().includes(q);
  const out = DB.clients.filter(hit).slice(0, 8).map((c) => ({ key: "c:" + c.id, name: clientName(c), sub: c.phone, tag: "Client" }));
  if (leads) out.push(...DB.leads.filter((l) => l.stage !== "came" && hit(l)).slice(0, 6).map((l) => ({ key: "l:" + l.id, name: clientName(l), sub: l.phone, tag: "Lead" })));
  return out;
}
document.addEventListener("input", (e) => {
  const inp = e.target.closest("[data-pickin]"); if (!inp) return;
  const box = inp.closest("[data-pick]"), list = $(".list", box);
  const hid = $("input[type=hidden]", box); hid.value = "";
  const res = searchPeople(inp.value, box.dataset.leads === "1");
  list.innerHTML = res.map((r) => `<button type="button" data-key="${esc(r.key)}"><span>${esc(r.name)} <small class="muted">${esc(r.sub)}</small></span><span class="tag ${r.tag === "Lead" ? "warn" : "info"}">${r.tag}</span></button>`).join("") || '<div class="muted" style="padding:10px 16px">No match</div>';
  list.classList.toggle("hidden", !inp.value.trim());
  box.dispatchEvent(new CustomEvent("pickchange", { bubbles: true }));
});
document.addEventListener("click", (e) => {
  const b = e.target.closest(".pick .list button[data-key]");
  if (b) {
    const box = b.closest("[data-pick]"); $("input[type=hidden]", box).value = b.dataset.key; $("[data-pickin]", box).value = b.firstElementChild.firstChild.textContent.trim();
    $(".list", box).classList.add("hidden"); box.dispatchEvent(new CustomEvent("pickchange", { bubbles: true, detail: b.dataset.key })); return;
  }
  if (!e.target.closest(".pick")) $$(".pick .list").forEach((l) => l.classList.add("hidden"));
});

/* table helpers */
function pager(total, page, per, key) {
  const pages = Math.max(1, Math.ceil(total / per));
  return `<div class="pager"><span class="muted">${total.toLocaleString("en-IN")} records</span><span>${page > 0 ? `<button class="btn small" data-act="page" data-k="${key}" data-d="-1">Previous</button> ` : ""}Page ${page + 1} of ${pages} ${page < pages - 1 ? `<button class="btn small" data-act="page" data-k="${key}" data-d="1">Next</button>` : ""}</span></div>`;
}
ACT.page = (el) => { const [a, b] = el.dataset.k.split("."); UI[a][b || "page"] += +el.dataset.d; render(); };
function csvDownload(name, head, rows) {
  const q = (s) => '"' + String(s ?? "").replace(/"/g, '""') + '"';
  const out = [head.map(q).join(",")].concat(rows.map((r) => r.map(q).join(","))).join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + out], { type: "text/csv" })); a.download = name; a.click();
}
const money = (n) => `<span class="nowrap">${inr(n)}</span>`;
