"use strict";
/* ================= doing things by voice or typing: add a client or lead, book, move or cancel, check in, invoice, payment =================
   The sentence is read (OpenAI through our server, with 07-cmd.js as the fallback), missing details are asked one at a time,
   and NOTHING is saved until the person says "confirm" or taps Confirm on the summary card. */
let TASK = null; // { type, f, lang, asking, step: "collect" | "pick" | "confirm", html, handsFree }

/* ---------- wording: en = English, hl = Hinglish, hi = Hindi ---------- */
const AT = {
  en: {
    title: { add_client: "New client", add_lead: "New lead", book: "Book appointment", reschedule: "Move appointment", cancel_appt: "Cancel appointment", set_status: "Change status", create_invoice: "New invoice", record_payment: "Record payment" },
    q: {
      kind: () => "Is this person a client (has visited the clinic) or a lead (has not visited yet)?",
      name: () => "What is the person's name?", phone: () => "What is the phone number?",
      person: () => "Which patient is this for? Say the name or phone number.", client: () => "Which client is this for? Say the name or phone number.",
      newPhone: (F) => `I could not find “${F.nameSaid}”. If they are new, tell me their phone number and I will add them as a lead. Otherwise say the correct name.`,
      for: () => "What are they coming for? Say the procedure or the concern (for example “acne” or “LHR full body”).",
      doctor: () => "Which doctor or therapist?", date: () => "Which date?", time: () => "At what time?", dateTime: () => "Which new date and time?",
      item: () => "What should be billed? Say the procedure, product or package.", itemPrice: (F, it) => `What is the price of “${it.name}”? It is not in the catalogue.`,
      invoice: () => "Which invoice is this payment for?", amount: (F, d) => `How much was paid?${d ? " (Due on this invoice: " + inr0(d) + ")" : ""}`, method: () => "How was it paid: UPI, card, cash, cheque or online?",
      status: () => "What should the status be: check-in, engaged, check-out, no show or cancelled?", appt: () => "Which appointment?",
    },
    drop: "Say “cancel” to drop this.", sayConfirm: "Say “confirm” or tap Confirm. To change something, just say it, for example “time 5 pm”.",
    confirm: "Confirm", cancel: "Cancel", open: "Open", dropped: "Okay, nothing was saved.",
    L: { person: "Person", phone: "Phone", email: "Email", gender: "Gender", concern: "Interested in", forWhat: "Appointment for", type: "Type", doctor: "Doctor", when: "When", status: "New status", current: "Now", items: "Items", discount: "Discount", subtotal: "Subtotal", tax: "GST", total: "Total", paid: "Paid now", due: "Due after this", invoice: "Invoice", amount: "Amount", method: "Method", dueNow: "Due on invoice", client: "Client", from: "From", to: "To", lead: "Lead (not a client yet)", takes: "Length" },
    min: (n) => `${n} min`,
    warn: { clash: (d, w, t) => `${d} already has ${w || "another appointment"} at ${t}. It will still be booked if you confirm.`, hours: "This is outside the usual clinic hours (9 AM to 8 PM).", leadToClient: (n) => `${n} is already a lead with this number. Confirming makes them a client, as if they came to the clinic.`, leadForm: (n) => `${n} is a lead, so the client form will open to finish checking them in.`, over: "This is more than the amount due." },
    err: { unknown: (n) => `I could not find “${n}”.`, lead: (n) => `${n} is a lead, not a client yet. Invoices and payments are only for clients.`, noAppt: (n) => `${n} has no appointment I can use for this.`, dupPhone: (n, no) => `This phone number already belongs to ${n} (${no}).`, dupLead: (n) => `This phone number already belongs to the lead ${n}.`, badPhone: "That is not a 10 digit phone number. Please say it again.", pastDate: "That date has already passed. Which date?", pastTime: "That time has already passed today. At what time?", noDue: (n) => `${n} has nothing pending, so there is no invoice to pay.`, over: (d) => `The due amount is only ${inr0(d)}. Say an amount up to that.`, noItem: "I need at least one item to bill.", failed: "Could not save. Please check the connection and try again.", noPerson: "I need a patient name or phone number." },
    done: { add_client: (n) => `${n} is now a client.`, add_lead: (n) => `${n} was added as a lead.`, book: (n, w) => `Booked ${n} on ${w}.`, reschedule: (n, w) => `Moved ${n}'s appointment to ${w}.`, cancel_appt: (n) => `Cancelled ${n}'s appointment.`, set_status: (n, s) => `${n} is now ${s}.`, create_invoice: (no) => `Invoice ${no} created.`, record_payment: (a, no) => `Recorded ${a} on invoice ${no}.`, needForm: "They are a lead, so the client form opened. Please complete it to finish checking them in." },
    optKind: ["Client", "Lead"], pickAppt: "Which appointment?", pickPerson: "Which person do you mean?", today: "today", typeLabel: { Consultation: "Consultation", Procedure: "Procedure", Counselling: "Counselling" },
  },
  hl: {
    title: { add_client: "Naya client", add_lead: "Naya lead", book: "Appointment book", reschedule: "Appointment badlein", cancel_appt: "Appointment cancel", set_status: "Status badlein", create_invoice: "Naya invoice", record_payment: "Payment darj karein" },
    q: {
      kind: () => "Ye client hai (clinic aa chuka hai) ya lead (abhi aaya nahi)?",
      name: () => "Unka naam kya hai?", phone: () => "Phone number kya hai?",
      person: () => "Kis patient ke liye? Naam ya phone number bataiye.", client: () => "Kis client ke liye? Naam ya phone number bataiye.",
      newPhone: (F) => `“${F.nameSaid}” naam ka koi nahi mila. Agar naye hain to phone number bataiye, main lead bana dunga. Warna sahi naam bataiye.`,
      for: () => "Kis liye aa rahe hain? Procedure ya concern bataiye (jaise “acne” ya “LHR full body”).",
      doctor: () => "Kaun se doctor ya therapist ke saath?", date: () => "Kis date ko?", time: () => "Kitne baje?", dateTime: () => "Nayi date aur time kya hai?",
      item: () => "Kya bill karna hai? Procedure, product ya package ka naam bataiye.", itemPrice: (F, it) => `“${it.name}” ki price kya hai? Ye catalogue mein nahi hai.`,
      invoice: () => "Ye payment kis invoice par?", amount: (F, d) => `Kitni payment mili?${d ? " (Is invoice par baaki: " + inr0(d) + ")" : ""}`, method: () => "Payment kaise hui: UPI, card, cash, cheque ya online?",
      status: () => "Status kya karna hai: check-in, engaged, check-out, no show ya cancelled?", appt: () => "Kaun sa appointment?",
    },
    drop: "Rokne ke liye “cancel” boliye.", sayConfirm: "“Confirm” boliye ya Confirm dabaiye. Kuch badalna ho to seedha boliye, jaise “time 5 baje”.",
    confirm: "Confirm", cancel: "Cancel", open: "Kholiye", dropped: "Theek hai, kuch save nahi hua.",
    L: { person: "Naam", phone: "Phone", email: "Email", gender: "Gender", concern: "Kis liye", forWhat: "Appointment kis liye", type: "Type", doctor: "Doctor", when: "Kab", status: "Naya status", current: "Abhi", items: "Items", discount: "Discount", subtotal: "Subtotal", tax: "GST", total: "Total", paid: "Abhi payment", due: "Baaki", invoice: "Invoice", amount: "Amount", method: "Tarika", dueNow: "Invoice par baaki", client: "Client", from: "Se", to: "Tak", lead: "Lead (abhi client nahi)", takes: "Time" },
    min: (n) => `${n} min`,
    warn: { clash: (d, w, t) => `${d} ke paas ${t} par pehle se ${w || "ek aur appointment"} hai. Confirm karne par bhi book ho jayega.`, hours: "Ye clinic ke aam time (subah 9 se shaam 8) ke bahar hai.", leadToClient: (n) => `${n} is number par pehle se lead hai. Confirm karne par wo client ban jayenge, jaise clinic aa gaye ho.`, leadForm: (n) => `${n} lead hain, isliye check-in poora karne ke liye client form khulega.`, over: "Ye baaki amount se zyada hai." },
    err: { unknown: (n) => `“${n}” naam ka koi nahi mila.`, lead: (n) => `${n} abhi lead hain, client nahi. Invoice aur payment sirf clients ke liye hain.`, noAppt: (n) => `${n} ka koi appointment nahi mila jo is kaam ke liye ho.`, dupPhone: (n, no) => `Ye number pehle se ${n} (${no}) ka hai.`, dupLead: (n) => `Ye number pehle se lead ${n} ka hai.`, badPhone: "Ye 10 digit ka number nahi hai. Phir se bataiye.", pastDate: "Ye date nikal chuki hai. Kaun si date?", pastTime: "Aaj ka ye time nikal chuka hai. Kitne baje?", noDue: (n) => `${n} ka kuch baaki nahi hai, isliye koi invoice pending nahi.`, over: (d) => `Baaki sirf ${inr0(d)} hai. Isse kam ya barabar amount bataiye.`, noItem: "Kam se kam ek item chahiye.", failed: "Save nahi ho paya. Connection dekhkar phir koshish karein.", noPerson: "Patient ka naam ya phone number chahiye." },
    done: { add_client: (n) => `${n} ab client hain.`, add_lead: (n) => `${n} lead ke roop mein jud gaye.`, book: (n, w) => `${n} ka appointment ${w} ko book ho gaya.`, reschedule: (n, w) => `${n} ka appointment ${w} par shift ho gaya.`, cancel_appt: (n) => `${n} ka appointment cancel ho gaya.`, set_status: (n, s) => `${n} ab ${s} hain.`, create_invoice: (no) => `Invoice ${no} ban gaya.`, record_payment: (a, no) => `Invoice ${no} par ${a} darj ho gaya.`, needForm: "Ye lead hain, isliye client form khul gaya hai. Check-in poora karne ke liye use bhariye." },
    optKind: ["Client", "Lead"], pickAppt: "Kaun sa appointment?", pickPerson: "Kaun sa patient? Chuniye.", today: "aaj", typeLabel: { Consultation: "Consultation", Procedure: "Procedure", Counselling: "Counselling" },
  },
  hi: {
    title: { add_client: "नया क्लाइंट", add_lead: "नया लीड", book: "अपॉइंटमेंट बुक", reschedule: "अपॉइंटमेंट बदलें", cancel_appt: "अपॉइंटमेंट रद्द", set_status: "स्थिति बदलें", create_invoice: "नया इनवॉइस", record_payment: "भुगतान दर्ज करें" },
    q: {
      kind: () => "ये क्लाइंट हैं (क्लिनिक आ चुके हैं) या लीड (अभी आए नहीं)?",
      name: () => "उनका नाम क्या है?", phone: () => "फ़ोन नंबर क्या है?",
      person: () => "किस मरीज़ के लिए? नाम या फ़ोन नंबर बताइए।", client: () => "किस क्लाइंट के लिए? नाम या फ़ोन नंबर बताइए।",
      newPhone: (F) => `“${F.nameSaid}” नाम का कोई नहीं मिला। अगर नए हैं तो फ़ोन नंबर बताइए, मैं लीड बना दूँगा। वरना सही नाम बताइए।`,
      for: () => "किस लिए आ रहे हैं? प्रोसीजर या समस्या बताइए (जैसे “acne” या “LHR full body”)।",
      doctor: () => "किस डॉक्टर या थेरेपिस्ट के साथ?", date: () => "किस तारीख को?", time: () => "कितने बजे?", dateTime: () => "नई तारीख और समय क्या है?",
      item: () => "क्या बिल करना है? प्रोसीजर, प्रोडक्ट या पैकेज का नाम बताइए।", itemPrice: (F, it) => `“${it.name}” की कीमत क्या है? ये कैटलॉग में नहीं है।`,
      invoice: () => "ये भुगतान किस इनवॉइस पर?", amount: (F, d) => `कितना भुगतान मिला?${d ? " (इस इनवॉइस पर बाकी: " + inr0(d) + ")" : ""}`, method: () => "भुगतान कैसे हुआ: UPI, कार्ड, कैश, चेक या ऑनलाइन?",
      status: () => "स्थिति क्या करनी है: check-in, engaged, check-out, no show या cancelled?", appt: () => "कौन सा अपॉइंटमेंट?",
    },
    drop: "रोकने के लिए “cancel” बोलिए।", sayConfirm: "“Confirm” बोलिए या Confirm दबाइए। कुछ बदलना हो तो सीधे बोलिए, जैसे “समय 5 बजे”।",
    confirm: "Confirm", cancel: "Cancel", open: "खोलिए", dropped: "ठीक है, कुछ सेव नहीं हुआ।",
    L: { person: "नाम", phone: "फ़ोन", email: "ईमेल", gender: "लिंग", concern: "किस लिए", forWhat: "अपॉइंटमेंट किस लिए", type: "प्रकार", doctor: "डॉक्टर", when: "कब", status: "नई स्थिति", current: "अभी", items: "आइटम", discount: "छूट", subtotal: "उप-योग", tax: "GST", total: "कुल", paid: "अभी भुगतान", due: "बाकी", invoice: "इनवॉइस", amount: "राशि", method: "तरीका", dueNow: "इनवॉइस पर बाकी", client: "क्लाइंट", from: "से", to: "तक", lead: "लीड (अभी क्लाइंट नहीं)", takes: "समय" },
    min: (n) => `${n} मिनट`,
    warn: { clash: (d, w, t) => `${d} के पास ${t} पर पहले से ${w || "एक और अपॉइंटमेंट"} है। Confirm करने पर भी बुक हो जाएगा।`, hours: "ये क्लिनिक के सामान्य समय (सुबह 9 से शाम 8) से बाहर है।", leadToClient: (n) => `${n} इस नंबर पर पहले से लीड हैं। Confirm करने पर वे क्लाइंट बन जाएँगे, जैसे क्लिनिक आ गए हों।`, leadForm: (n) => `${n} लीड हैं, इसलिए चेक-इन पूरा करने के लिए क्लाइंट फ़ॉर्म खुलेगा।`, over: "ये बाकी राशि से ज़्यादा है।" },
    err: { unknown: (n) => `“${n}” नाम का कोई नहीं मिला।`, lead: (n) => `${n} अभी लीड हैं, क्लाइंट नहीं। इनवॉइस और भुगतान सिर्फ़ क्लाइंट के लिए हैं।`, noAppt: (n) => `${n} का कोई उपयुक्त अपॉइंटमेंट नहीं मिला।`, dupPhone: (n, no) => `ये नंबर पहले से ${n} (${no}) का है।`, dupLead: (n) => `ये नंबर पहले से लीड ${n} का है।`, badPhone: "ये 10 अंकों का नंबर नहीं है। फिर से बताइए।", pastDate: "ये तारीख निकल चुकी है। कौन सी तारीख?", pastTime: "आज का ये समय निकल चुका है। कितने बजे?", noDue: (n) => `${n} का कुछ बाकी नहीं है, इसलिए कोई इनवॉइस पेंडिंग नहीं।`, over: (d) => `बाकी सिर्फ़ ${inr0(d)} है। इससे कम या बराबर राशि बताइए।`, noItem: "कम से कम एक आइटम चाहिए।", failed: "सेव नहीं हो पाया। कनेक्शन देखकर फिर कोशिश करें।", noPerson: "मरीज़ का नाम या फ़ोन नंबर चाहिए।" },
    done: { add_client: (n) => `${n} अब क्लाइंट हैं।`, add_lead: (n) => `${n} लीड के रूप में जुड़ गए।`, book: (n, w) => `${n} का अपॉइंटमेंट ${w} को बुक हो गया।`, reschedule: (n, w) => `${n} का अपॉइंटमेंट ${w} पर शिफ्ट हो गया।`, cancel_appt: (n) => `${n} का अपॉइंटमेंट रद्द हो गया।`, set_status: (n, s) => `${n} अब ${s} हैं।`, create_invoice: (no) => `इनवॉइस ${no} बन गया।`, record_payment: (a, no) => `इनवॉइस ${no} पर ${a} दर्ज हो गया।`, needForm: "ये लीड हैं, इसलिए क्लाइंट फ़ॉर्म खुल गया है। चेक-इन पूरा करने के लिए उसे भरिए।" },
    optKind: ["Client", "Lead"], pickAppt: "कौन सा अपॉइंटमेंट?", pickPerson: "कौन सा मरीज़? चुनिए।", today: "आज", typeLabel: { Consultation: "कंसल्टेशन", Procedure: "प्रोसीजर", Counselling: "काउंसलिंग" },
  },
};
const AL = () => AT[(TASK && TASK.lang) || "en"] || AT.en;

/* ---------- catalogue and staff helpers ---------- */
function catalogList() {
  const out = [];
  for (const p of DB.procedures) if (p.status !== "inactive") out.push({ kind: "Procedure", name: p.name, rate: num(p.price), tax: num(p.taxPercent), id: p.id });
  for (const p of DB.products) out.push({ kind: "Product", name: p.name, rate: num(p.price), tax: num(p.taxPercent), id: p.id });
  for (const p of DB.packages) out.push({ kind: "Package", name: p.name, rate: num(p.price), tax: num(p.taxPercent), id: p.id });
  for (const [name, v] of consultRates()) out.push({ kind: "Consultation", name, rate: num(v.rate), tax: num(v.tax), id: "" });
  return out;
}
function staffFromName(s) {
  const parts = String(s || "").replace(/^dr\.?\s*/i, "").split(/\s+/).filter((w) => w.length >= 2); if (!parts.length) return "";
  let best = null, score = 0;
  for (const st of DB.staff) { const nm = st.name.replace(/^dr\.?\s*/i, "").split(/\s+/); const sc = Math.max(0, ...parts.map((p) => Math.max(0, ...nm.map((n) => NLU.soundsLike(p, n))))); if (sc > score) { best = st; score = sc; } }
  return best && score >= 3 ? best.id : "";
}
function resolveItem(it) {
  const pool = catalogList().filter((e) => !it.kind || it.kind === "Other" || e.kind === it.kind || it.catalog);
  const hit = it.catalog ? pool.find((e) => e.kind === it.kind && e.name === it.name) : CMD.matchCatalog(it.name, pool.length ? pool : catalogList())[0] && CMD.matchCatalog(it.name, pool.length ? pool : catalogList())[0].entry;
  const base = { qty: Math.max(1, num(it.qty) || 1), discountType: "amount", discountValue: 0 };
  if (hit) return { ...base, kind: hit.kind, name: hit.name, refId: hit.id, rate: it.rate > 0 ? it.rate : hit.rate, taxPercent: hit.tax, needRate: false };
  return { ...base, kind: it.kind && it.kind !== "Procedure" ? it.kind : "Other", name: it.name, refId: "", rate: num(it.rate), taxPercent: 0, needRate: !(num(it.rate) > 0) };
}

/* ---------- reading what was said ---------- */
function cmdContext(asking) { return { mode: TASK ? TASK.type : "", today: todayKey(), staff: DB.staff.map((s) => ({ id: s.id, name: s.name })), catalog: catalogList(), asking: asking || "" }; }
const SKIP_AI = { phone: "phone", date: "date", time: "time", dateTime: "date", method: "method", amount: "amount", itemPrice: "amount", kind: "kind", status: "status", doctor: "doctor_id" };
async function readFields(text, asking) {
  const L = CMD.fields(text, cmdContext(asking));
  const skipKey = TASK && TASK.step === "confirm" ? "answer" : SKIP_AI[asking || ""];
  const localEnough = skipKey && (L[skipKey] || (skipKey === "amount" && L.full) || (asking === "dateTime" && L.time));
  if (ASSIST.aiDown || localEnough || (TASK && TASK.step === "confirm" && L.answer && text.trim().split(/\s+/).length <= 5)) return L;
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 9000), now = new Date(Date.now() + 19800000);
    const body = { text, today: todayKey(), weekday: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][now.getUTCDay()], nowTime: now.toISOString().slice(11, 16), staff: DB.staff.map((s) => s.name), procedures: DB.procedures.filter((p) => p.status !== "inactive").map((p) => p.name).slice(0, 150), pending: TASK ? { intent: TASK.type, asking: TASK.step === "confirm" ? "" : TASK.asking } : null };
    const res = await fetch("/api/crm/command", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
    clearTimeout(timer);
    if (res.status === 503) { ASSIST.aiDown = true; return L; }
    if (!res.ok) return L;
    const A = (await res.json()).result; if (!A) return L;
    const nameAsked = ["name", "person", "client", "newPhone"].includes(asking);
    return { ...L, intent: A.intent || L.intent, lang: A.lang || L.lang, name: nameAsked ? A.name || L.name : A.name, phone: A.phone || L.phone, email: A.email || L.email, gender: A.gender || L.gender, kind: A.kind || L.kind, appt_type: A.appt_type || L.appt_type, appt_for: A.appt_for || L.appt_for, doctor_id: staffFromName(A.doctor) || L.doctor_id, date: A.date || L.date, time: A.time || L.time, duration: A.duration || L.duration, status: A.status || L.status, items: A.items.length ? A.items : L.items, discount: A.discount || L.discount, amount: A.amount || L.amount, full: A.full || L.full, method: A.method || L.method, invoice_no: A.invoice_no || L.invoice_no, answer: A.answer || L.answer, abort: A.abort || L.abort, isQuestion: A.isQuestion };
  } catch (e) { return L; }
}

/* ---------- starting and driving a task ---------- */
const NEEDS_CLIENT = ["create_invoice", "record_payment"];
const USES_PERSON = ["book", "reschedule", "cancel_appt", "set_status", "create_invoice", "record_payment"];
function startFlow(type, lang) { TASK = { type, f: { items: [], dur: 0 }, lang: lang || "en", asking: "", step: "collect", html: "", handsFree: ASSIST.lastVoice }; }
function fpanel(html) { if (TASK) TASK.html = html; panel(html); }
function endFlow() { TASK = null; }
const optChips = (list) => `<div class="as-chips row">${list.map((o) => `<button type="button" class="as-chip" data-ask="${esc(o)}">${esc(o)}</button>`).join("")}</div>`;
const dropBtn = () => `<div class="as-actions"><button type="button" class="btn small" data-fcancel>${esc(AL().cancel)}</button></div>`;

async function actionTurn(text) {
  panel(`<div class="as-think"><span class="as-dots"></span>${esc(TXT.hl.thinking)}</div>`);
  const r = await readFields(text, TASK ? (TASK.step === "confirm" ? "" : TASK.asking) : "");
  if (!TASK) {
    const t = r.intent || CMD.intentOf(text); if (!t) return null; // not an instruction
    startFlow(t, r.lang);
  } else {
    if (r.abort || (TASK.step === "confirm" && r.answer === "no")) { const m = AL().dropped; endFlow(); return panel(msg(m)); }
    const again = CMD.intentOf(text);
    if (TASK.step !== "confirm" && again && again !== TASK.type && !(TASK.type === "add_person" && /^add_/.test(again)) && r.intent === again && !TASK.asking) { startFlow(again, TASK.lang); }
    else if (TASK.step === "confirm" && r.answer === "yes") return doCommit();
  }
  TASK.rawLast = text;
  mergeFields(r);
  return advance();
}

function mergeFields(r) {
  const F = TASK.f, a = TASK.asking, T = TASK.type;
  const nameOk = ["name", "person", "client", "newPhone"].includes(a) || !F.nameSaid;
  if (r.name && nameOk) { if (F.nameSaid && F.nameSaid !== r.name) { F.person = null; F.newPerson = null; F.pickedFor = ""; } F.nameSaid = r.name; }
  if (a === "name" && !r.name && r.rest) F.nameSaid = r.rest.split(" ").slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  if (r.phone) { F.phone = r.phone; if (a === "person" || a === "client") F.person = null; }
  else if (a === "phone") { const d = digits(TASK.rawLast || ""); if (d.length >= 3) F.badPhone = true; }
  if (r.email) F.email = r.email;
  if (r.gender) F.gender = r.gender;
  if (r.kind && T === "add_person") { TASK.type = r.kind === "lead" ? "add_lead" : "add_client"; }
  if (r.appt_for) { const m = CMD.matchCatalog(r.appt_for, catalogList().filter((e) => e.kind === "Procedure"))[0]; if (m && (m.all || m.hits >= 2)) { F.for = m.entry.name; F.type = "Procedure"; } else { F.for = r.appt_for; if (r.appt_type) F.type = r.appt_type; else if (!F.type) F.type = CMD.concernOf(r.appt_for) ? "Consultation" : F.type || "Consultation"; } }
  if (a === "for" && !F.for && r.appt_type === "Consultation") F.for = "General consultation";
  if (r.appt_type && !F.for) F.type = r.appt_type; else if (r.appt_type && r.appt_type !== "Procedure") F.type = r.appt_type;
  if (r.doctor_id) F.staffId = r.doctor_id;
  if (r.date) { F.date = r.date; F.badDate = r.date < todayKey(); }
  if (r.time) F.time = r.time;
  if (r.duration) F.dur = r.duration;
  if (r.status) F.status = r.status;
  if (r.items && r.items.length) for (const it of r.items) { const x = resolveItem(it); const ex = F.items.find((y) => y.name === x.name && y.kind === x.kind); if (ex) { ex.qty = x.qty; if (x.rate > 0) { ex.rate = x.rate; ex.needRate = false; } } else F.items.push(x); }
  if (a === "itemPrice" && r.amount) { const it = F.items.find((y) => y.needRate); if (it) { it.rate = r.amount; it.needRate = false; } }
  else if (r.amount) F.amount = r.amount;
  if (r.full) F.full = true;
  if (r.discount) F.discount = r.discount;
  if (r.method) F.method = r.method;
  if (r.invoice_no) F.invoiceNo = r.invoice_no;
  if (a === "invoice" && !r.invoice_no) { const m = digits(TASK.rawLast || ""); if (m) F.invoiceNo = m; }
}

/* find the patient the sentence is about */
function lookUp(F) {
  const toks = F.nameSaid ? NLU.tokenize(F.nameSaid).filter((t) => t.length >= 2) : [];
  const found = findPeople({ phone: F.phone || "", nameTokens: toks });
  return { toks, found };
}
function personStep() {
  const F = TASK.f, T = TASK.type, needClient = NEEDS_CLIENT.includes(T);
  if (F.person) return null;
  if (F.newPerson && F.newPerson.phone) return null;
  const { toks, found } = lookUp(F);
  if (!toks.length && !F.phone) return { ask: needClient ? "client" : "person" };
  if (!found.length) {
    if (T === "book" && toks.length) {
      if (F.phone && digits(F.phone).length >= 10) { F.newPerson = { name: F.nameSaid, phone: F.phone }; return null; }
      return { ask: "newPhone" };
    }
    return { fail: AL().err.unknown(F.nameSaid || F.phone) };
  }
  if (found.length > 1 && found[0].score - found[1].score < 0.25) { TASK.picks = found.filter((x) => found[0].score - x.score < 0.25).slice(0, 6).map((x) => ({ kind: x.kind, id: x.p.id })); return { pick: "person" }; }
  const top = found[0];
  if (needClient && top.kind !== "c") return { fail: AL().err.lead(clientName(top.p)) };
  F.person = { kind: top.kind, id: top.p.id }; ASSIST.ctxId = top.p.id; return null;
}
const personObj = (F) => (F.person ? (F.person.kind === "c" ? getClient(F.person.id) : getLead(F.person.id)) : null);
const personLabel = (F) => (F.person ? clientName(personObj(F)) : F.newPerson ? F.newPerson.name : F.nameSaid || "");

/* appointments of the chosen person that this task can act on */
function candidateAppts(F, T) {
  const I = ix(), list = ((F.person.kind === "c" ? I.apptByClient.get(F.person.id) : I.apptByLead.get(F.person.id)) || []).slice().sort((a, b) => a.start.localeCompare(b.start));
  const nowIso = new Date(Date.now() - 3 * 3600000).toISOString(), today = todayKey();
  if (T === "set_status") { const live = list.filter((a) => a.status !== "cancelled"); const td = live.filter((a) => dateKey(a.start) === today); return td.length ? td : live.filter((a) => a.start >= nowIso).slice(0, 3); }
  let up = list.filter((a) => a.start >= nowIso && !["cancelled", "no-show", "check-out"].includes(a.status));
  if (T === "cancel_appt" && F.date) up = up.filter((a) => dateKey(a.start) === F.date);
  return up;
}
const apptLine = (a) => `${fmtDate(a.start)}, ${fmtTime(a.start)}${a.for ? " · " + a.for : ""}${staffName(a.staffId) ? " · " + staffName(a.staffId) : ""}`;

/* what is still missing? Ask, show a choice list, or show the summary card */
function advance() {
  const F = TASK.f, T = TASK.type, A = AL();
  TASK.step = "collect"; TASK.asking = "";
  const ask = (key, opts, extra) => { TASK.asking = key; const text = A.q[key](F, extra); const speak = text; fpanel(`<div class="as-msg"><b>${esc(A.title[T] || A.title.add_client)}</b></div><div class="as-msg">${esc(text)}${F.note ? `<small class="as-note">${esc(F.note)}</small>` : ""}</div>${opts && opts.length ? optChips(opts) : ""}<div class="as-ex">${esc(A.drop)}</div>${dropBtn()}`); F.note = ""; sayFlow(speak); };
  const fail = (m) => { endFlow(); panel(msg(m)); };
  if (T === "add_person") return ask("kind", A.optKind);
  if (T === "add_client" || T === "add_lead") {
    if (!F.nameSaid) return ask("name");
    if (F.badPhone) { F.badPhone = false; F.phone = ""; F.note = A.err.badPhone; return ask("phone"); }
    if (!F.phone) return ask("phone");
    const dupC = DB.clients.find((x) => phone10(x.phone) === phone10(F.phone));
    if (dupC) return fail(A.err.dupPhone(clientName(dupC), dupC.no));
    const dupL = DB.leads.find((x) => phone10(x.phone) === phone10(F.phone) && x.stage !== "came");
    if (dupL && T === "add_lead") return fail(A.err.dupLead(clientName(dupL)));
    if (dupL) F.fromLead = dupL.id; else F.fromLead = "";
    return confirmCard();
  }
  // everything below needs a person
  const ps = personStep();
  if (ps && ps.fail) return fail(ps.fail);
  if (ps && ps.pick) return pickList(A.pickPerson, TASK.picks.map((p) => { const o = p.kind === "c" ? getClient(p.id) : getLead(p.id); return { key: p.kind + ":" + p.id, left: `${esc(clientName(o))} <small>${esc(o.phone || "")}</small>`, tag: p.kind === "c" ? "Client" : "Lead", cls: p.kind === "c" ? "info" : "warn" }; }));
  if (ps && ps.ask) return ask(ps.ask);
  if (T === "book") {
    if (F.badDate) { F.badDate = false; F.date = ""; F.note = A.err.pastDate; }
    if (!F.for) return ask("for", CONCERNS.slice(0, 6));
    if (!F.staffId) return ask("doctor", DB.staff.map((s) => s.name));
    if (!F.date) return ask("date", [A.today, "Kal"]);
    if (!F.time) return ask("time");
    if (F.date === todayKey() && F.time <= new Date(Date.now() + 19800000).toISOString().slice(11, 16)) { F.time = ""; F.note = A.err.pastTime; return ask("time"); }
    return confirmCard();
  }
  if (T === "reschedule" || T === "cancel_appt" || T === "set_status") {
    if (!F.apptId) {
      const c = candidateAppts(F, T);
      if (!c.length) return fail(A.err.noAppt(personLabel(F)));
      if (c.length === 1) F.apptId = c[0].id;
      else { TASK.picks = c.slice(0, 6).map((a) => ({ kind: "a", id: a.id })); return pickList(A.pickAppt, c.slice(0, 6).map((a) => ({ key: "a:" + a.id, left: esc(apptLine(a)), tag: STATUS_LABEL[a.status], cls: "info" }))); }
    }
    if (T === "set_status" && !F.status) return ask("status", ["Check-in", "Engaged", "Check-out", "No show"]);
    if (T === "reschedule") {
      if (F.badDate) { F.badDate = false; F.date = ""; F.note = A.err.pastDate; }
      if (!F.date && !F.time && !F.staffId) return ask("dateTime");
      const ap = DB.appointments.find((x) => x.id === F.apptId); if (F.time && !F.date) F.date = dateKey(ap.start);
    }
    return confirmCard();
  }
  if (T === "create_invoice") {
    if (!F.items.length) return ask("item");
    const np = F.items.find((it) => it.needRate); if (np) return ask("itemPrice", null, np);
    if ((F.amount || F.full) && !F.method) return ask("method", ["UPI", "Card", "Cash", "Cheque", "Online"]);
    if (F.full) { F.amount = invTotals(F).total; }
    if (F.amount && F.amount > invTotals(F).total + 0.5) { const t = invTotals(F).total; F.amount = 0; F.full = false; F.note = A.err.over(t); }
    return confirmCard();
  }
  if (T === "record_payment") {
    const inv = dueInvoices(F.person.id);
    if (!inv.length) return fail(A.err.noDue(personLabel(F)));
    if (!F.invoiceId) {
      let pick = F.invoiceNo ? inv.find((x) => x.i.no.endsWith("/" + F.invoiceNo) || x.i.no.replace(/\D/g, "").endsWith(F.invoiceNo)) : null;
      if (!pick && inv.length === 1) pick = inv[0];
      if (!pick) { TASK.picks = inv.slice(0, 6).map((x) => ({ kind: "i", id: x.i.id })); return pickList(A.q.invoice(), inv.slice(0, 6).map((x) => ({ key: "i:" + x.i.id, left: `${esc(x.i.no)} <small>${fmtDate(x.i.date)}</small>`, tag: inr0(x.k.due) + " due", cls: "warn" }))); }
      F.invoiceId = pick.i.id;
    }
    const cur = inv.find((x) => x.i.id === F.invoiceId) || { k: { due: 0 } };
    if (F.full && !F.amount) F.amount = cur.k.due;
    if (!F.amount) return ask("amount", null, cur.k.due);
    if (F.amount > cur.k.due + 0.5) { const d = cur.k.due; F.amount = 0; F.full = false; F.note = A.err.over(d); return ask("amount", null, d); }
    if (!F.method) return ask("method", ["UPI", "Card", "Cash", "Cheque", "Online"]);
    return confirmCard();
  }
  return fail(A.err.noPerson);
}
const dueInvoices = (clientId) => (ix().invByClient.get(clientId) || []).map((i) => ({ i, k: invCalc(i) })).filter((x) => x.k.due > 0.5).sort((a, b) => b.i.date.localeCompare(a.i.date));
function pickList(title, rows) {
  TASK.step = "pick";
  fpanel(`<div class="as-msg"><b>${esc(AL().title[TASK.type] || "")}</b></div><div class="as-ex">${esc(title)}</div>${rows.map((r) => `<button type="button" class="as-pick" data-fpick="${esc(r.key)}"><span>${r.left}</span><span class="tag ${r.cls}">${esc(r.tag)}</span></button>`).join("")}${dropBtn()}`);
  sayFlow(title);
}
function takePick(key) {
  if (!TASK) return; const [k, id] = key.split(":"), F = TASK.f;
  if (k === "c" || k === "l") { if (k === "l" && NEEDS_CLIENT.includes(TASK.type)) { const n = clientName(getLead(id)), m = AL().err.lead(n); endFlow(); return panel(msg(m)); } F.person = { kind: k, id }; ASSIST.ctxId = id; }
  else if (k === "a") F.apptId = id; else if (k === "i") F.invoiceId = id;
  advance();
}

/* ---------- the summary card ---------- */
function invTotals(F) {
  const items = F.items.map((it) => ({ ...it, discountType: "amount", discountValue: 0 }));
  if (F.discount) {
    const bases = items.map((it) => r2(num(it.qty) * num(it.rate))), sum = bases.reduce((s, x) => s + x, 0);
    let left = F.discount.type === "percent" ? 0 : Math.min(sum, F.discount.value);
    items.forEach((it, i) => { if (F.discount.type === "percent") { it.discountType = "percent"; it.discountValue = F.discount.value; } else { const share = i === items.length - 1 ? left : Math.min(left, r2((bases[i] / (sum || 1)) * F.discount.value)); it.discountValue = share; left = r2(left - share); } });
  }
  return { items, ...invCalc({ id: "__new", items }) };
}
const whenText = (date, time, dur) => { const s = fromIst(date, time); return `${fmtDate(s)}, ${fmtTime(s)}` + (dur ? ` – ${fmtTime(new Date(new Date(s).getTime() + dur * 60000).toISOString())}` : ""); };
function buildCard() {
  const F = TASK.f, T = TASK.type, A = AL(), L = A.L, rows = [], warns = [];
  if (T === "add_client" || T === "add_lead") {
    rows.push([L.person, F.nameSaid], [L.phone, F.phone]); if (F.email) rows.push([L.email, F.email]); if (F.gender) rows.push([L.gender, F.gender]); if (F.for && T === "add_lead") rows.push([L.concern, F.for]);
    if (T === "add_client" && F.fromLead) warns.push(A.warn.leadToClient(F.nameSaid));
  } else if (T === "book") {
    const dur = F.dur || (F.type === "Procedure" ? 45 : 30);
    rows.push([L.person, personLabel(F) + (F.newPerson ? " (" + F.newPerson.phone + ")" : "")]); if (F.person && F.person.kind === "l") rows.push(["", L.lead]); if (F.newPerson) rows.push(["", L.lead]);
    rows.push([L.forWhat, F.for], [L.type, A.typeLabel[F.type || "Consultation"]], [L.doctor, staffName(F.staffId)], [L.when, whenText(F.date, F.time, dur)]);
    const start = fromIst(F.date, F.time), end = new Date(new Date(start).getTime() + dur * 60000).toISOString();
    const clash = DB.appointments.find((x) => x.staffId === F.staffId && !["cancelled", "no-show"].includes(x.status) && x.start < end && (x.end || x.start) > start);
    if (clash) warns.push(A.warn.clash(staffName(F.staffId), (clientName(personOf(clash)) || ""), fmtTime(clash.start)));
    if (F.time < "09:00" || F.time > "20:00") warns.push(A.warn.hours);
    F.dur = dur;
  } else if (T === "reschedule") {
    const ap = DB.appointments.find((x) => x.id === F.apptId), nd = F.date || dateKey(ap.start), st = ist(ap.start), nt = F.time || `${String(st.h).padStart(2, "0")}:${String(st.mi).padStart(2, "0")}`, dur = ap.end ? Math.round((new Date(ap.end) - new Date(ap.start)) / 60000) : 30;
    rows.push([L.person, personLabel(F)], [L.forWhat, ap.for || "-"], [L.from, `${fmtDate(ap.start)}, ${fmtTime(ap.start)}`], [L.to, whenText(nd, nt, dur)]); if (F.staffId && F.staffId !== ap.staffId) rows.push([L.doctor, staffName(F.staffId)]);
    const sid = F.staffId || ap.staffId, start = fromIst(nd, nt), end = new Date(new Date(start).getTime() + dur * 60000).toISOString();
    const clash = DB.appointments.find((x) => x.id !== ap.id && x.staffId === sid && !["cancelled", "no-show"].includes(x.status) && x.start < end && (x.end || x.start) > start);
    if (clash) warns.push(A.warn.clash(staffName(sid), (clientName(personOf(clash)) || ""), fmtTime(clash.start)));
    if (nt < "09:00" || nt > "20:00") warns.push(A.warn.hours);
    F.nd = nd; F.nt = nt;
  } else if (T === "cancel_appt" || T === "set_status") {
    const ap = DB.appointments.find((x) => x.id === F.apptId); const st = T === "cancel_appt" ? "cancelled" : F.status; F.newStatus = st;
    rows.push([L.person, personLabel(F)], [L.forWhat, ap.for || "-"], [L.when, `${fmtDate(ap.start)}, ${fmtTime(ap.start)}`], [L.doctor, staffName(ap.staffId)], [L.current, STATUS_LABEL[ap.status]], [L.status, STATUS_LABEL[st]]);
    if (F.person.kind === "l" && ["check-in", "engaged", "check-out"].includes(st)) warns.push(A.warn.leadForm(personLabel(F)));
  } else if (T === "create_invoice") {
    const t = invTotals(F);
    rows.push([L.client, personLabel(F)]);
    t.lines.forEach((l) => rows.push([L.items, `${l.name} × ${l.qty}  ·  ${inr0(l.total)}`]));
    if (F.discount) rows.push([L.discount, F.discount.type === "percent" ? F.discount.value + "%" : inr0(F.discount.value)]);
    rows.push([L.total, inr0(t.total)]);
    if (F.amount) { rows.push([L.paid, `${inr0(F.amount)} · ${F.method}`], [L.due, inr0(Math.max(0, t.total - F.amount))]); }
  } else if (T === "record_payment") {
    const inv = ix().inv.get(F.invoiceId), k = invCalc(inv);
    rows.push([L.client, personLabel(F)], [L.invoice, `${inv.no} · ${fmtDate(inv.date)}`], [L.dueNow, inr0(k.due)], [L.amount, inr0(F.amount)], [L.method, F.method], [L.due, inr0(Math.max(0, k.due - F.amount))]);
  }
  return { rows, warns };
}
function confirmCard() {
  const A = AL(), { rows, warns } = buildCard(); TASK.step = "confirm"; TASK.asking = "";
  const html = `<div class="as-head"><div><b>${esc(A.title[TASK.type])}</b><div class="muted">${esc(A.sayConfirm)}</div></div></div>${rows.map(([l, v]) => `<div class="as-row"><span class="as-l">${esc(l)}</span><span class="as-v" ${l ? "" : 'style="grid-column:1/-1"'}>${esc(v)}</span></div>`).join("")}${warns.map((w) => `<div class="as-warn">${esc(w)}</div>`).join("")}<div class="as-actions"><button type="button" class="btn primary" data-fconfirm>${esc(A.confirm)}</button><button type="button" class="btn" data-fcancel>${esc(A.cancel)}</button></div>`;
  fpanel(html);
  sayFlow(rows.filter(([l]) => l).map(([l, v]) => `${l}: ${v}`).join(". ") + ". " + A.sayConfirm.split(".")[0]);
}

/* ---------- saving: only reached after Confirm ---------- */
const splitName = (n) => { const p = String(n || "").trim().split(/\s+/); return [p[0] || "", p.slice(1).join(" ")]; };
const blankClient = () => ({ gender: "", dob: "", yob: "", phone2: "", occupation: "", heightIn: "", weight: "", bmi: "", tags: [], address: { flat: "", locality: "", city: "", state: "", country: "India", pin: "" }, source: "", salesPerson: "", referredBy: "", gstin: "", medicalHistory: "", notes: "", photo: "", events: [] });
async function doCommit() {
  if (TASK.busy) return; TASK.busy = true;
  const F = TASK.f, T = TASK.type, A = AL(); let done = "", openHash = "";
  panel(`<div class="as-think"><span class="as-dots"></span>${esc(TXT.hl.thinking)}</div>`);
  try {
    if (T === "add_client") {
      const [fn, ln] = splitName(F.nameSaid), lead = F.fromLead ? getLead(F.fromLead) : null;
      const no = "SFV" + (await nextNo("client"));
      const rec = { ...blankClient(), id: lead ? lead.id : uid("c"), no, createdAt: new Date().toISOString(), firstName: fn, lastName: ln, gender: F.gender || "", phone: F.phone, email: F.email || "", source: lead ? lead.source || "" : "", notes: lead ? lead.notes || "" : "" };
      DB.clients.push(rec);
      if (lead) { lead.stage = "came"; lead.clientId = rec.id; lead.cameOn = new Date().toISOString(); for (const a of DB.appointments) if (a.leadId === lead.id) { a.clientId = rec.id; a.leadId = ""; } }
      save(); done = A.done.add_client(clientName(rec)); openHash = "#/client/" + rec.id;
    } else if (T === "add_lead") {
      const [fn, ln] = splitName(F.nameSaid);
      const rec = { id: uid("l"), stage: "contacted", createdAt: new Date().toISOString(), from: "new", firstName: fn, lastName: ln, phone: F.phone, email: F.email || "", interest: F.for || "", source: "", salesPerson: "", notes: "" };
      DB.leads.push(rec); save(); done = A.done.add_lead(clientName(rec)); openHash = "#/leads";
    } else if (T === "book") {
      let kind = F.person ? F.person.kind : "l", pid = F.person ? F.person.id : "";
      if (F.newPerson) { const [fn, ln] = splitName(F.newPerson.name); const lead = { id: uid("l"), firstName: fn, lastName: ln, phone: F.newPerson.phone, email: "", interest: F.for, source: "", salesPerson: "", stage: "booked", notes: "", createdAt: new Date().toISOString(), from: "new" }; DB.leads.push(lead); kind = "l"; pid = lead.id; }
      const start = fromIst(F.date, F.time), end = new Date(new Date(start).getTime() + (F.dur || 30) * 60000).toISOString();
      DB.appointments.push({ id: uid("a"), clientId: kind === "c" ? pid : "", leadId: kind === "l" ? pid : "", start, end, for: F.for, type: F.type || "Consultation", staffId: F.staffId, status: "scheduled", room: "", notes: "" });
      if (kind === "l") recomputeLeadStage(getLead(pid));
      save(); done = A.done.book(F.newPerson ? F.newPerson.name : personLabel(F), `${fmtDate(start)}, ${fmtTime(start)}`); UI.appt.date = F.date; openHash = "#/appointments";
    } else if (T === "reschedule") {
      const ap = DB.appointments.find((x) => x.id === F.apptId), dur = ap.end ? new Date(ap.end) - new Date(ap.start) : 1800000;
      ap.start = fromIst(F.nd, F.nt); ap.end = new Date(new Date(ap.start).getTime() + dur).toISOString(); if (F.staffId) ap.staffId = F.staffId;
      save(); done = A.done.reschedule(personLabel(F), `${fmtDate(ap.start)}, ${fmtTime(ap.start)}`); UI.appt.date = dateKey(ap.start); openHash = "#/appointments";
    } else if (T === "cancel_appt" || T === "set_status") {
      const ap = DB.appointments.find((x) => x.id === F.apptId); setStatus(ap.id, F.newStatus);
      done = F.person.kind === "l" && ["check-in", "engaged", "check-out"].includes(F.newStatus) ? A.done.needForm : T === "cancel_appt" ? A.done.cancel_appt(personLabel(F)) : A.done.set_status(personLabel(F), STATUS_LABEL[F.newStatus]);
    } else if (T === "create_invoice") {
      const t = invTotals(F), date = new Date().toISOString();
      const inv = { id: uid("inv"), no: "SFV/" + fyOf(date) + "/" + (await nextNo("invoice")), date, clientId: F.person.id, items: t.items.map((it) => ({ kind: it.kind, name: it.name, refId: it.refId || "", qty: it.qty, rate: it.rate, discountType: it.discountType, discountValue: it.discountValue, taxPercent: it.taxPercent })), notes: "", salesPerson: "", gstin: DB.clinic.gstin, stockMoves: [] };
      for (const it of inv.items) if (it.kind === "Product") inv.stockMoves.push(...deductStock(it).moves);
      DB.invoices.push(clone(inv));
      if (F.amount > 0) DB.payments.push({ id: uid("p"), invoiceId: inv.id, clientId: inv.clientId, date, amount: F.amount, method: F.method || "Other", ref: "", status: "success", notes: "" });
      save(); done = A.done.create_invoice(inv.no); openHash = "#/invoice/" + inv.id;
    } else if (T === "record_payment") {
      const inv = ix().inv.get(F.invoiceId);
      DB.payments.push({ id: uid("p"), invoiceId: inv.id, clientId: inv.clientId, date: new Date().toISOString(), amount: F.amount, method: F.method, ref: "", status: "success", notes: "" });
      save(); done = A.done.record_payment(inr0(F.amount), inv.no); openHash = "#/invoice/" + inv.id;
    }
  } catch (e) { TASK.busy = false; TASK.step = "confirm"; return fpanel(`<div class="as-msg">${esc(A.err.failed)}</div><div class="as-actions"><button type="button" class="btn primary" data-fconfirm>${esc(A.confirm)}</button><button type="button" class="btn" data-fcancel>${esc(A.cancel)}</button></div>`); }
  const lang = TASK.lang; endFlow(); render(); toast(done);
  panel(`<div class="as-msg"><b>${esc(done)}</b></div>${openHash ? `<div class="as-actions"><button type="button" class="btn small" data-fgo="${esc(openHash)}">${esc(AT[lang].open)}</button></div>` : ""}`);
  sayFlow(done, true);
}

/* read the prompt aloud when the person is talking, then listen for the answer */
function sayFlow(text, last) {
  if (!ASSIST.lastVoice || !window.speechSynthesis || !text) return;
  const u = new SpeechSynthesisUtterance(String(text).replace(/[₹]/g, "rupees ")); const lg = (TASK && TASK.lang) || "en"; u.lang = lg === "en" ? "en-IN" : "hi-IN";
  if (!last && TASK && TASK.handsFree) u.onend = () => { if (TASK && ASSIST.state === "idle") startVoice(); };
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
