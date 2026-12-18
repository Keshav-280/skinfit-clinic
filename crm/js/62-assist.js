"use strict";
/* ================= smart search: type or speak a question, in Hindi, Hinglish or English =================
   What the question means: OpenAI (through our server), with the word-list reader in 06-nlu.js as the fallback.
   The ANSWER is always worked out here from the clinic data, so the numbers are exact. */
const ASSIST = { ctxId: "", state: "idle", rec: null, aiDown: false, browserVoice: false, last: null, lastVoice: false };
const SR_API = window.SpeechRecognition || window.webkitSpeechRecognition;

/* ---------- wording in three languages: en = English, hl = Hinglish (Roman), hi = Hindi (Devanagari) ---------- */
const TXT = {
  en: {
    r_procedures: "Procedures done", sessions: (n) => `${n} session${n === 1 ? "" : "s"}`, upcoming: (n) => `${n} more booked`, none: "None yet",
    r_billedProc: "Procedures billed", billedProc: (n, a) => `${n} billed · ${inr0(a)}`,
    r_paid: "Payment received", inPays: (n) => `in ${n} payment${n === 1 ? "" : "s"}`,
    r_pending: "Pending amount", nothingPending: "Nothing pending", acrossInv: (n) => `across ${n} invoice${n === 1 ? "" : "s"}`,
    r_billed: "Total billed", r_visits: "Visits", times: (n) => `${n} time${n === 1 ? "" : "s"}`, lastOn: (d) => `last on ${d}`,
    r_next: "Next appointment", noNext: "None booked", r_appts: "Appointments", r_consults: "Consultations", r_products: "Products bought", r_packages: "Packages",
    sessionsLeft: (n) => `${n} session${n === 1 ? "" : "s"} left`, r_phone: "Phone", r_email: "Email", r_address: "Address", notRecorded: "Not recorded",
    r_invoices: "Invoices", r_doctor: "Seen by", r_stage: "Status", r_overview: "Payments",
    stage: { contacted: "Lead: contacted", booked: "Lead: appointment booked", came: "Came to clinic", lost: "Lead: not interested" },
    leadNote: "Not a client yet: no visit so far.", noFacetForLead: "Not a client yet, so no payments or procedures.",
    unknown: "No patient found with that name.", which: "Which patient do you mean?", noPerson: "Say which patient, for example “Priya Francis”.",
    notUnderstood: "I could not understand that. You can ask, for example:", open: "Open profile", listen: "Listen", thinking: "Thinking…", listening: "Listening… speak now",
    transcribing: "Writing down what you said…", noSpeech: "I did not hear anything. Tap the mic and try again.", ex: "Try asking",
    c_appts: (p) => `Appointments ${p}`, c_count: (n) => `${n} appointment${n === 1 ? "" : "s"}`, c_revenue: (p) => `Revenue ${p}`, c_services: "services", c_products: "products", c_collected: "Money collected",
    c_leads: "Leads", c_people: "Clients", c_pendingAll: "Total pending", c_from: (n) => `from ${n} clients`, c_stock: "Stock alerts", c_low: (n) => `${n} below reorder level`, c_near: (n) => `${n} near expiry`, c_ok: "Stock looks fine",
    st: { contacted: "Contacted", booked: "Booked", came: "Came" },
    P: { today: "today", tomorrow: "tomorrow", yesterday: "yesterday", week: "this week", lastweek: "last week", month: "this month", lastmonth: "last month", year: "this year", all: "so far" },
    examples: ["How many procedures has this patient taken, how much paid and how much pending?", "How many appointments today?", "Revenue this month", "Total pending payment"],
  },
  hl: {
    r_procedures: "Procedures ho chuke", sessions: (n) => `${n} session${n === 1 ? "" : "s"}`, upcoming: (n) => `${n} aur booked hain`, none: "Abhi tak koi nahi",
    r_billedProc: "Procedures bill hue", billedProc: (n, a) => `${n} bill hue · ${inr0(a)}`,
    r_paid: "Payment mil chuki", inPays: (n) => `${n} payment${n === 1 ? "" : "s"} mein`,
    r_pending: "Baaki amount", nothingPending: "Kuch baaki nahi", acrossInv: (n) => `${n} invoice${n === 1 ? "" : "s"} par`,
    r_billed: "Total bill", r_visits: "Visits", times: (n) => `${n} baar`, lastOn: (d) => `last: ${d}`,
    r_next: "Agla appointment", noNext: "Koi booked nahi", r_appts: "Appointments", r_consults: "Consultations", r_products: "Products liye", r_packages: "Packages",
    sessionsLeft: (n) => `${n} session${n === 1 ? "" : "s"} baaki`, r_phone: "Phone", r_email: "Email", r_address: "Address", notRecorded: "Record nahi hai",
    r_invoices: "Invoices", r_doctor: "Kisne dekha", r_stage: "Status", r_overview: "Payments",
    stage: { contacted: "Lead: baat hui", booked: "Lead: appointment booked", came: "Clinic aa chuka hai", lost: "Lead: interested nahi" },
    leadNote: "Abhi client nahi hai: ab tak visit nahi hua.", noFacetForLead: "Abhi client nahi hai, isliye payment ya procedure nahi.",
    unknown: "Is naam ka koi patient nahi mila.", which: "Kaun sa patient? Chuniye.", noPerson: "Kis patient ke baare mein? Naam bataiye, jaise “Priya Francis”.",
    notUnderstood: "Samajh nahi aaya. Aise puchiye:", open: "Profile kholiye", listen: "Suniye", thinking: "Soch raha hoon…", listening: "Sun raha hoon… boliye",
    transcribing: "Aapki baat likh raha hoon…", noSpeech: "Kuch sunai nahi diya. Mic dabakar phir boliye.", ex: "Aise puchiye",
    c_appts: (p) => `Appointments ${p}`, c_count: (n) => `${n} appointment${n === 1 ? "" : "s"}`, c_revenue: (p) => `Revenue ${p}`, c_services: "services", c_products: "products", c_collected: "Collection (paise mile)",
    c_leads: "Leads", c_people: "Clients", c_pendingAll: "Kul baaki", c_from: (n) => `${n} clients ka`, c_stock: "Stock alerts", c_low: (n) => `${n} reorder level se kam`, c_near: (n) => `${n} ki expiry paas hai`, c_ok: "Stock theek hai",
    st: { contacted: "Baat hui", booked: "Booked", came: "Aaye" },
    P: { today: "aaj", tomorrow: "kal", yesterday: "beete kal", week: "is hafte", lastweek: "pichle hafte", month: "is mahine", lastmonth: "pichle mahine", year: "is saal", all: "ab tak" },
    examples: ["Is patient ne kitne procedures liye, kitni payment ho gayi aur kitna baaki hai?", "Aaj kitne appointments hain?", "Is mahine ka revenue kitna hai?", "Kul kitna payment pending hai?"],
  },
  hi: {
    r_procedures: "पूरे हुए प्रोसीजर", sessions: (n) => `${n} सेशन`, upcoming: (n) => `${n} और बुक हैं`, none: "अभी तक कोई नहीं",
    r_billedProc: "बिल किए गए प्रोसीजर", billedProc: (n, a) => `${n} बिल हुए · ${inr0(a)}`,
    r_paid: "मिल चुका भुगतान", inPays: (n) => `${n} भुगतान में`,
    r_pending: "बकाया राशि", nothingPending: "कुछ बकाया नहीं", acrossInv: (n) => `${n} इनवॉइस पर`,
    r_billed: "कुल बिल", r_visits: "विज़िट", times: (n) => `${n} बार`, lastOn: (d) => `आख़िरी: ${d}`,
    r_next: "अगला अपॉइंटमेंट", noNext: "कोई बुक नहीं", r_appts: "अपॉइंटमेंट", r_consults: "कंसल्टेशन", r_products: "खरीदे गए प्रोडक्ट", r_packages: "पैकेज",
    sessionsLeft: (n) => `${n} सेशन बाकी`, r_phone: "फ़ोन", r_email: "ईमेल", r_address: "पता", notRecorded: "दर्ज नहीं",
    r_invoices: "इनवॉइस", r_doctor: "किसने देखा", r_stage: "स्थिति", r_overview: "भुगतान",
    stage: { contacted: "लीड: बात हुई", booked: "लीड: अपॉइंटमेंट बुक", came: "क्लिनिक आ चुके हैं", lost: "लीड: इच्छुक नहीं" },
    leadNote: "अभी क्लाइंट नहीं हैं: अब तक विज़िट नहीं हुआ।", noFacetForLead: "अभी क्लाइंट नहीं हैं, इसलिए कोई भुगतान या प्रोसीजर नहीं।",
    unknown: "इस नाम का कोई मरीज़ नहीं मिला।", which: "कौन सा मरीज़? चुनिए।", noPerson: "किस मरीज़ के बारे में? नाम बताइए, जैसे “Priya Francis”।",
    notUnderstood: "समझ नहीं आया। ऐसे पूछिए:", open: "प्रोफ़ाइल खोलिए", listen: "सुनिए", thinking: "सोच रहा हूँ…", listening: "सुन रहा हूँ… बोलिए",
    transcribing: "आपकी बात लिख रहा हूँ…", noSpeech: "कुछ सुनाई नहीं दिया। माइक दबाकर फिर बोलिए।", ex: "ऐसे पूछिए",
    c_appts: (p) => `अपॉइंटमेंट ${p}`, c_count: (n) => `${n} अपॉइंटमेंट`, c_revenue: (p) => `रेवेन्यू ${p}`, c_services: "सेवाएँ", c_products: "प्रोडक्ट", c_collected: "वसूली (पैसे मिले)",
    c_leads: "लीड", c_people: "क्लाइंट", c_pendingAll: "कुल बकाया", c_from: (n) => `${n} क्लाइंट का`, c_stock: "स्टॉक अलर्ट", c_low: (n) => `${n} रीऑर्डर लेवल से कम`, c_near: (n) => `${n} की एक्सपायरी पास है`, c_ok: "स्टॉक ठीक है",
    st: { contacted: "बात हुई", booked: "बुक", came: "आए" },
    P: { today: "आज", tomorrow: "कल", yesterday: "बीते कल", week: "इस हफ्ते", lastweek: "पिछले हफ्ते", month: "इस महीने", lastmonth: "पिछले महीने", year: "इस साल", all: "अब तक" },
    examples: ["इस मरीज़ ने कितने प्रोसीजर लिए, कितनी पेमेंट हो गई और कितना बकाया है?", "आज कितने अपॉइंटमेंट हैं?", "इस महीने का रेवेन्यू कितना है?", "कुल कितनी पेमेंट पेंडिंग है?"],
  },
};

/* ---------- what we know about one person ---------- */
function factsOf(c) {
  const I = ix(), now = new Date().toISOString();
  const appts = (I.apptByClient.get(c.id) || []).slice().sort((a, b) => a.start.localeCompare(b.start));
  const done = appts.filter((a) => a.type === "Procedure" && a.status === "check-out");
  const upProc = appts.filter((a) => a.type === "Procedure" && a.start > now && !["cancelled", "no-show", "check-out"].includes(a.status));
  const by = {}; done.forEach((a) => { const k = a.for || "Procedure"; by[k] = (by[k] || 0) + 1; });
  const calc = (I.invByClient.get(c.id) || []).map((i) => ({ i, k: invCalc(i) })).sort((a, b) => b.i.date.localeCompare(a.i.date));
  const lines = (kind) => calc.flatMap(({ k }) => k.lines.filter((l) => l.kind === kind && l.name));
  const procLines = lines("Procedure"), prodLines = lines("Product");
  const s = clientStats(c.id);
  const pays = DB.payments.filter((p) => p.clientId === c.id && p.status === "success");
  const visits = appts.filter((a) => ["check-in", "engaged", "check-out"].includes(a.status));
  const nextAppt = appts.find((a) => a.start > now && !["cancelled", "no-show", "check-out"].includes(a.status));
  const lastVisit = visits[visits.length - 1];
  const prodBy = {}; prodLines.forEach((l) => { prodBy[l.name] = (prodBy[l.name] || 0) + num(l.qty); });
  return { appts, done, upProc, breakdown: Object.entries(by).sort((x, y) => y[1] - x[1]), calc, procLines, prodLines, prodBy: Object.entries(prodBy).sort((x, y) => y[1] - x[1]), s, pays, visits, nextAppt, lastVisit,
    dues: calc.filter((x) => x.k.due > 0.5), consults: appts.filter((a) => a.type === "Consultation" && ["check-in", "engaged", "check-out"].includes(a.status)), packages: DB.clientPackages.filter((p) => p.clientId === c.id) };
}
const listText = (pairs, max = 5) => pairs.slice(0, max).map(([n, c]) => `${n}${c > 1 ? " ×" + c : ""}`).join(", ") + (pairs.length > max ? ` +${pairs.length - max}` : "");

function personAnswer(person, parse, lang) {
  const T = TXT[lang], p = person.p, f = new Set(parse.facets), rows = [];
  const base = { title: clientName(p), sub: [p.no, p.phone].filter(Boolean).join(" · "), openId: person.kind === "c" ? p.id : "", openLead: person.kind === "l" };
  if (person.kind === "l") {
    const ap = (ix().apptByLead.get(p.id) || []).filter((a) => a.status !== "cancelled").sort((a, b) => b.start.localeCompare(a.start))[0];
    rows.push({ label: T.r_stage, value: T.stage[p.stage] || p.stage, sub: T.leadNote });
    if (p.interest) rows.push({ label: T.r_appts, value: ap ? `${fmtDate(ap.start)}, ${fmtTime(ap.start)}` : T.noNext, sub: p.interest });
    else if (ap) rows.push({ label: T.r_next, value: `${fmtDate(ap.start)}, ${fmtTime(ap.start)}`, sub: ap.for || "" });
    if (f.has("phone")) rows.push({ label: T.r_phone, value: p.phone || T.notRecorded });
    if ([...f].some((x) => ["procedures", "paid", "pending", "billed", "payment", "invoices", "products"].includes(x))) rows.push({ label: "", value: T.noFacetForLead });
    return { ...base, rows };
  }
  const F = factsOf(p), s = F.s;
  const wantAll = !f.size, payAny = f.has("payment");
  const wantPaid = f.has("paid") || (payAny && !f.has("pending") && !f.has("billed")), wantPending = f.has("pending") || (payAny && !f.has("paid") && !f.has("billed")), wantBilled = f.has("billed") || (payAny && !f.has("paid") && !f.has("pending"));
  if (f.has("procedures") || wantAll) {
    const bq = F.procLines.reduce((t, l) => t + num(l.qty), 0), bamt = F.procLines.reduce((t, l) => t + l.total, 0);
    rows.push({ label: T.r_procedures, value: F.done.length ? T.sessions(F.done.length) : T.none, sub: [F.breakdown.length ? listText(F.breakdown) : "", F.upProc.length ? T.upcoming(F.upProc.length) : ""].filter(Boolean).join(" · ") });
    if (F.procLines.length) rows.push({ label: T.r_billedProc, value: `${T.sessions(bq)} · ${inr0(bamt)}`, sub: listText(Object.entries(F.procLines.reduce((m, l) => ((m[l.name] = (m[l.name] || 0) + num(l.qty)), m), {})).sort((a, b) => b[1] - a[1])) });
  }
  if (wantAll) rows.push({ label: T.r_overview, value: `${T.r_billed} ${inr0(s.billed)} · ${T.r_paid} ${inr0(s.paid)}`, sub: s.pending > 0.5 ? `${T.r_pending}: ${inr0(s.pending)}` : T.nothingPending, tone: s.pending > 0.5 ? "bad" : "" });
  else {
    if (wantBilled) rows.push({ label: T.r_billed, value: inr(s.billed), sub: F.calc.length ? T.acrossInv(F.calc.length) : "" });
    if (wantPaid) rows.push({ label: T.r_paid, value: inr(s.paid), sub: F.pays.length ? T.inPays(F.pays.length) : "", tone: "good" });
    if (wantPending) rows.push({ label: T.r_pending, value: s.pending > 0.5 ? inr(s.pending) : T.nothingPending, sub: s.pending > 0.5 ? T.acrossInv(F.dues.length) + (F.dues.length ? ": " + F.dues.slice(0, 3).map((x) => `${x.i.no} ${inr0(x.k.due)}`).join(", ") : "") : "", tone: s.pending > 0.5 ? "bad" : "" });
  }
  if (f.has("visits") || f.has("last") || wantAll) rows.push({ label: T.r_visits, value: s.visits ? T.times(s.visits) : T.none, sub: F.lastVisit ? T.lastOn(fmtDate(F.lastVisit.start)) : "" });
  if (f.has("next") || f.has("appointments") || wantAll) rows.push({ label: T.r_next, value: F.nextAppt ? `${fmtDate(F.nextAppt.start)}, ${fmtTime(F.nextAppt.start)}` : T.noNext, sub: F.nextAppt ? [F.nextAppt.for, staffName(F.nextAppt.staffId)].filter(Boolean).join(" · ") : "" });
  if (f.has("consultations")) rows.push({ label: T.r_consults, value: F.consults.length ? T.times(F.consults.length) : T.none, sub: F.consults.length ? T.lastOn(fmtDate(F.consults[F.consults.length - 1].start)) : "" });
  if (f.has("products")) rows.push({ label: T.r_products, value: F.prodBy.length ? listText(F.prodBy, 6) : T.none });
  if (f.has("packages")) rows.push({ label: T.r_packages, value: F.packages.length ? F.packages.map((k) => `${k.name}: ${T.sessionsLeft(k.items.reduce((t, i) => t + i.total - i.used, 0))}`).join(", ") : T.none });
  if (f.has("invoices")) rows.push({ label: T.r_invoices, value: F.calc.length ? String(F.calc.length) : T.none, sub: F.calc[0] ? `${F.calc[0].i.no} · ${fmtDate(F.calc[0].i.date)} · ${inr0(F.calc[0].k.total)}` : "" });
  if (f.has("doctor")) rows.push({ label: T.r_doctor, value: F.lastVisit ? staffName(F.lastVisit.staffId) || T.notRecorded : T.none });
  if (f.has("phone")) rows.push({ label: T.r_phone, value: p.phone || T.notRecorded });
  if (f.has("email")) rows.push({ label: T.r_email, value: p.email || T.notRecorded });
  if (f.has("address")) { const a = p.address || {}; rows.push({ label: T.r_address, value: [a.flat, a.locality, a.city, a.state, a.pin].filter(Boolean).join(", ") || T.notRecorded }); }
  return { ...base, rows };
}

/* ---------- questions about the whole clinic ---------- */
function periodRange(p) {
  const t = todayKey();
  if (p === "tomorrow") { const d = addDays(t, 1); return [d, d]; }
  if (p === "yesterday") { const d = addDays(t, -1); return [d, d]; }
  if (p === "lastweek") { const from = addDays(weekStart(t), -7); return [from, addDays(from, 6)]; }
  const r = revPreset(p === "lastmonth" ? "last" : p); return [r.from, r.to];
}
function clinicAnswer(parse, lang) {
  const T = TXT[lang], f = new Set(parse.facets), rows = [], period = parse.period || null;
  if (f.has("revenue")) {
    const per = period || "month", [from, to] = periodRange(per);
    let svc = 0, prod = 0; for (const l of revLines()) if (l.dk >= from && l.dk <= to) { if (l.kind === "Product") prod += l.amount; else svc += l.amount; }
    const got = DB.payments.filter((p) => p.status === "success" && dateKey(p.date) >= from && dateKey(p.date) <= to).reduce((t, p) => t + num(p.amount), 0);
    rows.push({ label: T.c_revenue(T.P[per]), value: inr0(svc + prod), sub: `${T.c_services} ${inr0(svc)} · ${T.c_products} ${inr0(prod)}` });
    rows.push({ label: T.c_collected, value: inr0(got), tone: "good" });
  }
  if (f.has("appointments") || (period && !f.has("revenue") && !f.has("leads") && !f.has("stock") && !f.has("pending") && !f.has("paid") && !f.has("payment") && !f.has("people"))) {
    const per = period || "today", [from, to] = periodRange(per);
    const list = DB.appointments.filter((a) => dateKey(a.start) >= from && dateKey(a.start) <= to && a.status !== "cancelled").sort((a, b) => a.start.localeCompare(b.start));
    const by = {}; list.forEach((a) => { by[STATUS_LABEL[a.status]] = (by[STATUS_LABEL[a.status]] || 0) + 1; });
    rows.push({ label: T.c_appts(T.P[per]), value: T.c_count(list.length), sub: Object.entries(by).map(([k, v]) => `${k} ${v}`).join(" · ") });
    if (parse.list || list.length <= 8) for (const a of list.slice(0, 12)) rows.push({ label: fmtTime(a.start), value: personName(a), sub: [a.for, staffName(a.staffId), STATUS_LABEL[a.status]].filter(Boolean).join(" · ") });
  }
  if (f.has("leads")) { const c = (st) => DB.leads.filter((l) => l.stage === st).length; rows.push({ label: T.c_leads, value: String(DB.leads.filter((l) => l.stage !== "lost").length), sub: `${T.st.contacted} ${c("contacted")} · ${T.st.booked} ${c("booked")} · ${T.st.came} ${c("came")}` }); }
  if (f.has("people")) rows.push({ label: T.c_people, value: String(DB.clients.length), sub: `${T.c_leads}: ${DB.leads.filter((l) => l.stage !== "lost").length}` });
  if (f.has("pending") || ((f.has("payment") || f.has("paid")) && !f.has("revenue"))) {
    const owing = DB.clients.map((c) => ({ c, s: clientStats(c.id) })).filter((x) => x.s.pending > 0.5).sort((a, b) => b.s.pending - a.s.pending);
    const total = owing.reduce((t, x) => t + x.s.pending, 0);
    rows.push({ label: T.c_pendingAll, value: inr0(total), sub: T.c_from(owing.length), tone: total > 0 ? "bad" : "" });
    for (const x of owing.slice(0, 5)) rows.push({ label: x.c.no, value: clientName(x.c), sub: inr0(x.s.pending), tone: "bad" });
  }
  if (f.has("stock")) {
    const al = DB.stock.map((s) => ({ s, f: stockFlags(s) })), low = al.filter((x) => x.f.low), near = al.filter((x) => x.f.near || x.f.expired);
    rows.push({ label: T.c_stock, value: low.length || near.length ? [low.length ? T.c_low(low.length) : "", near.length ? T.c_near(near.length) : ""].filter(Boolean).join(" · ") : T.c_ok, sub: [...low, ...near].slice(0, 6).map((x) => x.s.name).join(", ") });
  }
  return rows.length ? { title: "", sub: "", rows } : null;
}

/* ---------- finding the person a question is about ---------- */
function findPeople(parse) {
  const pool = [...DB.clients.map((p) => ({ kind: "c", p })), ...DB.leads.filter((l) => l.stage !== "came").map((p) => ({ kind: "l", p }))];
  if (parse.phone) { const d = parse.phone.slice(-10); return pool.filter((x) => digits(x.p.phone).endsWith(d) || (d.length >= 6 && digits(x.p.phone).includes(d))).slice(0, 6).map((x) => ({ ...x, score: 9 })); }
  const toks = parse.nameTokens; if (!toks.length) return [];
  const scored = pool.map((x) => {
    const parts = [...String(x.p.firstName || "").split(/\s+/), ...String(x.p.lastName || "").split(/\s+/)].filter(Boolean);
    let matched = 0, score = 0;
    for (const t of toks) { const best = Math.max(0, ...parts.map((pt) => NLU.soundsLike(t, pt))); if (best > 0) { matched++; score += best; } }
    const need = toks.length >= 3 ? toks.length - 1 : toks.length;
    return { ...x, matched, score: matched >= need && matched > 0 ? score + (x.kind === "c" ? 0.5 : 0) : 0 };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  return scored;
}

/* ---------- understanding: AI first, word lists as the fallback ---------- */
async function understand(text) {
  const local = NLU.parse(text);
  const worthAsking = local.tokens.length >= 3 || local.facets.length;
  if (!worthAsking || ASSIST.aiDown) return local;
  try {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 9000);
    const res = await fetch("/api/crm/understand", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }), signal: ctl.signal });
    clearTimeout(timer);
    if (res.status === 503) { ASSIST.aiDown = true; return local; } // OpenAI is not set up on this server
    if (!res.ok) return local;
    const ai = (await res.json()).result;
    if (!ai) return local;
    // keep the local reading for anything the AI did not give
    return { ...ai, facets: ai.facets.length ? ai.facets : local.facets, period: ai.period || local.period, phone: ai.phone || local.phone, nameTokens: ai.nameTokens.length ? ai.nameTokens : (ai.pronoun ? [] : local.nameTokens), pronoun: ai.pronoun || (local.pronoun && !ai.nameTokens.length) };
  } catch (e) { return local; }
}

/* ---------- the question box ---------- */
const $as = (s) => document.querySelector(s);
const clientOnScreen = () => (location.hash.match(/^#\/client\/([^/]+)/) || [])[1] || "";
function setOpen(open) { $as("#assist").classList.toggle("open", open); }
function panel(html) { $as("#gres").innerHTML = `<div class="as-in"><div class="as-body">${html}</div></div>`; setOpen(true); }
function closeAssist() { setOpen(false); }
const msg = (t) => `<div class="as-msg">${esc(t)}</div>`;
const chips = (lang, list) => `<div class="as-ex">${TXT[lang].ex}</div><div class="as-chips">${list.map((q) => `<button type="button" class="as-chip" data-ask="${esc(q)}">${esc(q)}</button>`).join("")}</div>`;
function suggestPanel() {
  const onClient = clientOnScreen();
  const list = onClient ? [TXT.hl.examples[0], "Iska next appointment kab hai?", "Iske kitne products liye?", "Iska invoice banao"] : [TXT.hl.examples[1], TXT.hl.examples[2], TXT.hl.examples[3], "Priya Francis ne kitne procedures liye?", "Naya lead add karo", "Priya Francis ko kal 4 baje book karo"];
  panel(chips("hl", list));
}
function answerHtml(ans, lang) {
  const T = TXT[lang];
  return `${ans.title ? `<div class="as-head"><div><b>${esc(ans.title)}</b><div class="muted">${esc(ans.sub)}</div></div><span class="as-tools">${ans.openId ? `<button type="button" class="btn small" data-open="${esc(ans.openId)}">${esc(T.open)}</button>` : ""}<button type="button" class="btn small" data-listen>${esc(T.listen)}</button></span></div>` : `<div class="as-tools right"><button type="button" class="btn small" data-listen>${esc(T.listen)}</button></div>`}
  ${ans.rows.map((r) => `<div class="as-row ${r.tone || ""}">${r.label ? `<span class="as-l">${esc(r.label)}</span>` : ""}<span class="as-v" ${r.label ? "" : 'style="grid-column:1/-1"'}>${esc(r.value)}${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</span></div>`).join("")}`;
}
const sayText = (ans) => [ans.title, ...ans.rows.map((r) => [r.label, r.value, r.sub].filter(Boolean).join(", "))].filter(Boolean).join(". ").replace(/[₹]/g, "rupees ");
function showAnswer(ans, lang) { ASSIST.last = { ans, lang }; panel(answerHtml(ans, lang)); }
function choosePanel(cands, parse, lang) {
  ASSIST.pending = parse;
  panel(`<div class="as-ex">${esc(TXT[lang].which)}</div>${cands.slice(0, 6).map((x) => `<button type="button" class="as-pick" data-pick="${x.kind}:${esc(x.p.id)}"><span>${esc(clientName(x.p))} <small>${esc(x.p.phone)}</small></span><span class="tag ${x.kind === "l" ? "warn" : "info"}">${x.kind === "l" ? "Lead" : "Client"}</span></button>`).join("")}`);
}

async function ask(text, forcedPerson) {
  text = String(text || "").trim(); if (!text) return suggestPanel();
  panel(`<div class="as-think"><span class="as-dots"></span>${esc(TXT.hl.thinking)}</div>`);
  // doing something (add, book, move, cancel, invoice, payment): asks for what is missing and saves only after Confirm
  if (!forcedPerson && (TASK || CMD.intentOf(text))) { const done = await actionTurn(text); if (done !== null) { if (TASK) $as("#gs").value = ""; return; } }
  const parse = forcedPerson ? { ...ASSIST.pending } : await understand(text);
  if (!forcedPerson && parse.isCommand) { const done = await actionTurn(text); if (done !== null) { if (TASK) $as("#gs").value = ""; return; } }
  if (!forcedPerson) ASSIST.pending = null;
  const lang = parse.lang || "en", T = TXT[lang];
  // which person?
  const onClient = clientOnScreen();
  const clinicOnlyFacet = parse.facets.some((f) => ["revenue", "leads", "stock", "people"].includes(f)) && !parse.phone;
  const clinicOnly = parse.facets.some((f) => ["revenue", "leads", "stock", "people"].includes(f)) || (parse.period && !parse.pronoun && !parse.nameTokens.length && !parse.phone && parse.period !== "all");
  let person = null;
  if (forcedPerson) { const [k, id] = forcedPerson.split(":"); const p = k === "c" ? getClient(id) : getLead(id); person = p && { kind: k, p }; }
  else if (!clinicOnlyFacet && (parse.nameTokens.length || parse.phone)) {
    const found = findPeople(parse);
    if (!found.length) return panel(msg(T.unknown));
    if (found.length > 1 && found[0].score - found[1].score < 0.25) return choosePanel(found.filter((x) => found[0].score - x.score < 0.25), parse, lang);
    person = found[0];
  } else if (parse.pronoun) {
    const id = onClient || ASSIST.ctxId; const p = id && (getClient(id) || getLead(id));
    if (!p) return panel(msg(T.noPerson));
    person = { kind: getClient(id) ? "c" : "l", p };
  } else if (!clinicOnly && onClient && parse.facets.length) person = { kind: "c", p: getClient(onClient) };
  if (person) { ASSIST.ctxId = person.p.id; return showAnswer(personAnswer(person, parse, lang), lang); }
  if (parse.facets.length || parse.period) { const a = clinicAnswer(parse, lang); if (a) return showAnswer(a, lang); }
  // not a question: plain search by name, phone or number
  const found = searchPeople(text, true);
  if (found.length) return panel(found.map((r) => `<button type="button" class="as-pick" data-pick="${esc(r.key)}"><span>${esc(r.name)} <small>${esc(r.sub)}</small></span><span class="tag ${r.tag === "Lead" ? "warn" : "info"}">${r.tag}</span></button>`).join(""));
  panel(msg(T.notUnderstood) + chips(lang, T.examples));
}

/* ---------- voice: record, send to OpenAI through our server, then ask ---------- */
const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
function setMic(state) { ASSIST.state = state; const b = $as("#gs-mic"); if (b) { b.classList.toggle("rec", state === "listening"); b.setAttribute("aria-label", state === "listening" ? "Stop listening" : "Ask by voice"); } }
function voiceHints() { return [...DB.procedures.slice(0, 40).map((p) => p.name), ...DB.staff.map((s) => s.name)].slice(0, 40); }
async function startVoice() {
  if (ASSIST.state === "listening") return stopVoice();
  if (ASSIST.state !== "idle") return;
  if (ASSIST.browserVoice && SR_API) return startBrowserVoice();
  if (!navigator.mediaDevices || !window.MediaRecorder) return SR_API ? startBrowserVoice() : toast("This browser cannot use the microphone. Please type the question.", true);
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { return toast("Please allow the microphone for this site, then tap the mic again.", true); }
  const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m)) || "";
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : {}), chunks = []; ASSIST.rec = rec;
  let heard = false, lastLoud = 0, started = Date.now(), timer = null, ctx = null;
  try { // stop by itself after a pause in speaking
    ctx = new (window.AudioContext || window.webkitAudioContext)(); const an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an); const buf = new Uint8Array(an.fftSize);
    timer = setInterval(() => { an.getByteTimeDomainData(buf); let sum = 0; for (const v of buf) sum += ((v - 128) / 128) ** 2; const rms = Math.sqrt(sum / buf.length); const now = Date.now();
      if (rms > 0.03) { heard = true; lastLoud = now; }
      if ((heard && now - lastLoud > 1500) || now - started > 25000 || (!heard && now - started > 8000)) stopVoice(); }, 120);
  } catch (e) { timer = setTimeout(stopVoice, 9000); }
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.onstop = async () => {
    clearInterval(timer); clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); if (ctx) ctx.close().catch(() => {});
    const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
    if (!heard || blob.size < 1500) { setMic("idle"); return panel(msg(TXT.hl.noSpeech)); }
    setMic("busy"); panel(`<div class="as-think"><span class="as-dots"></span>${esc(TXT.hl.transcribing)}</div>`);
    try {
      const fd = new FormData(); fd.append("audio", blob, "speech.webm"); fd.append("hint", JSON.stringify(voiceHints()));
      const res = await fetch("/api/crm/transcribe", { method: "POST", credentials: "same-origin", body: fd });
      if (res.status === 503 && SR_API) { ASSIST.browserVoice = true; setMic("idle"); return panel(msg("Voice through OpenAI is not set up on this server. Tap the mic again to use the browser's own listening.")); }
      if (!res.ok) { setMic("idle"); return panel(msg(res.status === 422 ? TXT.hl.noSpeech : "Could not turn the voice into text. Please type the question.")); }
      const text = (await res.json()).text; $as("#gs").value = text; setMic("idle"); ASSIST.lastVoice = true; ask(text);
    } catch (e) { setMic("idle"); panel(msg("Could not reach the server. Please type the question.")); }
  };
  rec.start(); setMic("listening"); panel(`<div class="as-think"><span class="as-dots"></span>${esc(TXT.hl.listening)}</div>`);
}
function stopVoice() { if (ASSIST.rec && ASSIST.rec.state !== "inactive") ASSIST.rec.stop(); else if (ASSIST.sr) ASSIST.sr.stop(); }
function startBrowserVoice() {
  const sr = new SR_API(); ASSIST.sr = sr; sr.lang = "hi-IN"; sr.interimResults = true; sr.continuous = false;
  sr.onresult = (e) => { let t = ""; for (const r of e.results) t += r[0].transcript; $as("#gs").value = t; if (e.results[e.results.length - 1].isFinal) { setMic("idle"); ASSIST.lastVoice = true; ask(t); } };
  sr.onerror = () => { setMic("idle"); panel(msg("Could not hear that. Please try again or type the question.")); };
  sr.onend = () => { if (ASSIST.state === "listening") setMic("idle"); };
  setMic("listening"); panel(`<div class="as-think"><span class="as-dots"></span>${esc(TXT.hl.listening)}</div>`); sr.start();
}
function speak() {
  if (!ASSIST.last || !window.speechSynthesis) return toast("This browser cannot read aloud.", true);
  const { ans, lang } = ASSIST.last, u = new SpeechSynthesisUtterance(sayText(ans)); u.lang = lang === "en" ? "en-IN" : "hi-IN"; speechSynthesis.cancel(); speechSynthesis.speak(u);
}

function assistInit() {
  const input = $as("#gs");
  input.addEventListener("focus", () => { if (TASK && TASK.html) return panel(TASK.html); if (!input.value.trim()) suggestPanel(); });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ASSIST.lastVoice = false; ask(input.value); } if (e.key === "Escape") { closeAssist(); input.blur(); } });
  let t = null; // while typing a plain name, show matches straight away
  input.addEventListener("input", () => { clearTimeout(t); if (TASK) return; const v = input.value.trim(); if (!v) return suggestPanel(); t = setTimeout(() => { const p = NLU.parse(v); if (!p.facets.length && !p.pronoun && !p.period && p.tokens.length < 3) ask(v); }, 220); });
  $as("#gs-mic").addEventListener("click", startVoice);
  $as("#gres").addEventListener("click", (e) => {
    const fp = e.target.closest("[data-fpick]"); if (fp) return takePick(fp.dataset.fpick);
    if (e.target.closest("[data-fconfirm]")) { if (TASK && TASK.step === "confirm") doCommit(); return; }
    if (e.target.closest("[data-fcancel]")) { const m = AL().dropped; endFlow(); input.value = ""; panel(msg(m)); return; }
    const go = e.target.closest("[data-fgo]"); if (go) { closeAssist(); input.value = ""; location.hash = go.dataset.fgo; return; }
    const c = e.target.closest("[data-ask]"); if (c) { ASSIST.lastVoice = false; input.value = TASK ? "" : c.dataset.ask; return ask(c.dataset.ask); }
    const o = e.target.closest("[data-open]"); if (o) { closeAssist(); input.value = ""; location.hash = "#/client/" + o.dataset.open; return; }
    const pk = e.target.closest("[data-pick]");
    if (pk) { const [k, id] = pk.dataset.pick.split(":"); if (ASSIST.pending) return ask(input.value, pk.dataset.pick); closeAssist(); input.value = ""; if (k === "c") location.hash = "#/client/" + id; else { UI.leads.q = clientName(getLead(id)); location.hash = "#/leads"; render(); } return; }
    if (e.target.closest("[data-listen]")) speak();
  });
  document.addEventListener("mousedown", (e) => { if (!e.target.closest("#assist")) closeAssist(); });
  window.addEventListener("hashchange", () => { ASSIST.pending = null; });
}
