"use strict";
/* ================= reading a spoken or typed COMMAND (Hindi, Hinglish, English) =================
   Pure functions, no clinic data of their own: what is wanted, and the details in the sentence
   (name, phone, date, time, doctor, amount...). Used when OpenAI is not available, and to fill any
   gap in what OpenAI returned. Nothing here saves anything: saving happens only after the person confirms. */
const CMD = (() => {
  const W = (s) => s.split(/\s+/).filter(Boolean);
  const dig = (s) => String(s || "").replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));
  const low = (s) => dig(s).toLowerCase().replace(/\s+/g, " ").trim();
  const has = (text, list) => list.some((w) => text.includes(w));
  const cs = (list) => new Set(W(list).map((w) => NLU.canon(w)));
  const toks = (text) => NLU.tokenize(text);
  const inSet = (set, t) => set.has(NLU.canon(t));

  /* ---------- what is wanted ---------- */
  const ADD = cs("add new naya nayi naye create register banao bana banado banalo jodo jod likho likh darj enroll nikalo nikal generate जोड़ो जोड़ बनाओ बना नया नई नए रजिस्टर दर्ज एड क्रिएट");
  const BOOK = cs("book booking schedule fix lagao lagado slot reserve बुक बुकिंग शेड्यूल लगाओ लगा फिक्स");
  const CANCEL = cs("cancel cancelled cancle radd hatao hata हटाओ रद्द कैंसल कैन्सल");
  const RESCHED = cs("reschedule rescheduled shift move badlo badal badalna postpone prepone बदलो बदल शिफ्ट रीशेड्यूल");
  const APPT = cs("appointment appointments apointment booking slot sitting अपॉइंटमेंट अपोइंटमेंट बुकिंग");
  const CLIENT = cs("client clients patient patients mareez mariz marij customer क्लाइंट पेशेंट मरीज मरीज़");
  const LEAD = cs("lead leads enquiry inquiry लीड पूछताछ");
  const INVOICE = cs("invoice bill rasid इनवॉइस बिल रसीद");
  const PAYN = cs("payment paisa paise rupaye rupees rupee rs amount advance deposit पेमेंट पैसे पैसा रुपये रुपए जमा एडवांस");
  const RECV = cs("received receive recieved liya liye le lo lelo mila mile aaya aaye jama collect collected record daalo dalo dal paid pay diya diye diya-hai mark प्राप्त लिया लिए ले लो मिला मिले जमा आया आए डालो दिया दिए");
  const UNIT_THOUSAND = cs("hazaar hazar hajar thousand k हजार हज़ार");
  const UNIT_LAKH = cs("lakh lac lakhs लाख");

  function intentOf(text) {
    const raw = low(text), t = toks(raw);
    if (!t.length) return "";
    const any = (set) => t.some((w) => inSet(set, w));
    const joined = " " + t.map(NLU.canon).join(" ") + " ";
    const hasAmt = amountOf(raw) > 0 || fullWord(raw);
    // status changes
    if (/check ?in|checkin|चेक ?इन|aa (gaye|gaya|gayi|gai)|आ गए|आ गया|आ गई|pahunch|पहुँच/.test(raw.replace(/-/g, " "))) return "set_status";
    if (/check ?out|checkout|चेक ?आउट|\bengaged\b|एंगेज|no ?show|nahi (aaye|aaya|aayi)|नहीं आए|नहीं आया/.test(raw.replace(/-/g, " "))) return "set_status";
    if (any(CANCEL) && (any(APPT) || (!any(INVOICE) && !any(PAYN)))) return "cancel_appt";
    if (any(RESCHED)) return "reschedule";
    if (hasAmt && any(RECV) && !any(INVOICE) && (any(PAYN) || methodOf(raw) || /\bne\b|ने/.test(raw))) return "record_payment";
    if (any(INVOICE) && (any(ADD) || /\b(banao|bana|kar do|karo|kardo|generate|create|nikalo)\b/.test(raw))) return "create_invoice";
    if (any(BOOK) || (any(APPT) && (any(ADD) || /\b(karo|kardo|kar do|lagao)\b/.test(raw)))) return "book";
    if (any(LEAD) && any(ADD)) return "add_lead";
    if (any(CLIENT) && any(ADD)) return "add_client";
    if (any(ADD) && (phoneOf(raw) || t.length >= 2) && !any(INVOICE)) return "add_person";
    return "";
  }

  /* ---------- small readers ---------- */
  const YES = cs("yes yeah yep yup ok okay haan han haa ha ji jee theek thik sahi confirm confirmed done sure correct bilkul हाँ हां जी ठीक सही कन्फर्म बिलकुल");
  const NO = cs("no nope nahi nahin na mat nako नहीं नही ना मत");
  const STOPW = ["rehne do", "rehne de", "chhodo", "chhod do", "chodo", "cancel", "stop", "abort", "never mind", "nevermind", "forget it", "band karo", "ruko", "रहने दो", "छोड़ो", "छोड़ दो", "रुको", "कैंसल", "बंद करो", "nahi chahiye", "रहने दे"];
  const FILLER = cs("hai hain kar karo kardo do de dena dijiye kijiye please plz pls bhi to toh ye yeh wahi bas ab abhi sab is it that the a ek dum ho hoga hogi");
  function yesNo(text) {
    const raw = low(text), t = toks(raw); if (!t.length) return "";
    if (STOPW.some((p) => raw.includes(p))) return "no";
    const pure = (set) => t.every((w) => inSet(set, w) || inSet(FILLER, w));
    const n = t.filter((w) => inSet(NO, w)).length, y = t.filter((w) => inSet(YES, w)).length;
    if (n && !y && pure(NO)) return "no";
    if (y && !n && pure(YES)) return "yes";
    if (!n && !y && /^(kar do|kardo|kar dijiye|kar dena|kar de)$/.test(raw.replace(/[.!]/g, "").trim())) return "yes";
    return "";
  }
  const abortWord = (text) => { const raw = low(text); return STOPW.filter((p) => p !== "cancel").some((p) => raw.includes(p)) || /^(cancel|stop|abort)$/.test(raw.trim()); };

  function phoneOf(text) {
    const m = dig(text).match(/(?:\+?\s*91[\s-]*)?((?:\d[\s-]?){10,12})/);
    if (!m) return "";
    const d = m[1].replace(/\D/g, "");
    return d.length >= 10 ? d.slice(-10) : "";
  }
  const emailOf = (text) => (String(text).match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [""])[0].toLowerCase();

  function amountOf(text) {
    const raw = low(text).replace(/(\d),(?=\d)/g, "$1").replace(/₹/g, " rs ");
    const t = raw.split(/\s+/);
    for (let i = 0; i < t.length; i++) {
      const m = t[i].match(/^(\d+(?:\.\d+)?)(k|हजार)?$/);
      if (!m) continue;
      let v = parseFloat(m[1]);
      if (m[2] === "k") v *= 1000;
      const nx = t[i + 1] || "";
      if (UNIT_THOUSAND.has(NLU.canon(nx))) v *= 1000; else if (UNIT_LAKH.has(NLU.canon(nx))) v *= 100000;
      if (/^\d{10,}$/.test(m[1])) continue; // a phone number
      if (/^(am|pm|baje|bje|%|percent|min|mins|minute|minutes|hour|hr|sessions?|sitting|baar)$/.test(nx) || /^बजे|^मिनट|^घंटे/.test(nx)) continue;
      if (/^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*$/.test(nx) || /^(tareekh|tarikh|तारीख)/.test(nx)) continue;
      if (v >= 1 && (v >= 100 || /rs|rupee|rupaye|रुपये|रुपए|paise|पैसे|₹/.test(raw) || UNIT_THOUSAND.has(NLU.canon(nx)) || UNIT_LAKH.has(NLU.canon(nx)))) return Math.round(v * 100) / 100;
    }
    return 0;
  }
  const fullWord = (text) => /\b(full|poora|pura|pure|poore|saara|sara|sab|whole|entire|complete|fully)\b|पूरा|पूरी|सारा|सब/.test(low(text));

  const METHODS = [["UPI", /\b(upi|gpay|g ?pay|google ?pay|phone ?pe|phonepe|paytm|bhim|qr)\b|यूपीआई|जीपे|फोनपे/], ["Card", /\b(card|debit|credit|swipe|pos|machine)\b|कार्ड/], ["Cash", /\b(cash|naqad|nakad|नकद|कैश)\b/], ["Cheque", /\b(cheque|cheq|chq)\b|चेक(?:\s|$)/], ["Online", /\b(online|net ?banking|neft|imps|rtgs|transfer|bank)\b|ऑनलाइन|बैंक/]];
  const methodOf = (text) => { const raw = low(text); for (const [m, re] of METHODS) if (re.test(raw)) return m; return ""; };

  const genderOf = (text) => { const raw = low(text); if (/\b(female|woman|lady|girl|mahila|ladki|aurat)\b|महिला|लड़की/.test(raw)) return "Female"; if (/\b(male|man|boy|gentleman|ladka|aadmi)\b|पुरुष|लड़का/.test(raw)) return "Male"; return ""; };
  const kindOf = (text) => { const t = toks(low(text)); if (t.some((w) => inSet(LEAD, w))) return "lead"; if (t.some((w) => inSet(CLIENT, w))) return "client"; return ""; };

  function statusOf(text) {
    const raw = low(text).replace(/-/g, " ");
    if (/check ?out|checkout|चेक ?आउट|complete|completed|khatam|ho gaya|हो गया|खत्म/.test(raw)) return "check-out";
    if (/no ?show|nahi (aaye|aaya|aayi)|नहीं आए|नहीं आया|नहीं आई/.test(raw)) return "no-show";
    if (/engaged|andar|shuru|started|एंगेज|अंदर|शुरू/.test(raw)) return "engaged";
    if (/check ?in|checkin|aa (gaye|gaya|gayi|gai)|pahunch|चेक ?इन|आ गए|आ गया|आ गई|पहुँच/.test(raw)) return "check-in";
    if (/cancel|radd|रद्द|कैंसल/.test(raw)) return "cancelled";
    return "";
  }

  function discountOf(text) {
    const raw = low(text);
    let m = raw.match(/(\d+(?:\.\d+)?)\s*(%|percent|pratishat|प्रतिशत|persent)/);
    if (m) return { type: "percent", value: parseFloat(m[1]) };
    m = raw.match(/(?:discount|chhoot|chhut|off|छूट|डिस्काउंट)\s*(?:of|ka|ki|:)?\s*(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)/) || raw.match(/(\d+(?:\.\d+)?)\s*(?:rs\.?|₹|rupees|rupaye)?\s*(?:discount|off|chhoot|chhut|छूट|डिस्काउंट)/);
    if (m) return { type: "amount", value: parseFloat(m[1]) };
    return null;
  }

  /* ---------- dates and times ---------- */
  const WD = { monday: 1, mon: 1, somvar: 1, somwar: 1, सोमवार: 1, tuesday: 2, tue: 2, tues: 2, mangalvar: 2, mangalwar: 2, मंगलवार: 2, wednesday: 3, wed: 3, budhvar: 3, budhwar: 3, बुधवार: 3, thursday: 4, thu: 4, thur: 4, thurs: 4, guruvar: 4, guruwar: 4, brihaspativar: 4, veervar: 4, गुरुवार: 4, वीरवार: 4, friday: 5, fri: 5, shukravar: 5, shukrawar: 5, शुक्रवार: 5, saturday: 6, sat: 6, shanivar: 6, shaniwar: 6, शनिवार: 6, sunday: 0, sun: 0, ravivar: 0, raviwar: 0, itwar: 0, रविवार: 0 };
  const MO = { jan: 1, january: 1, जनवरी: 1, feb: 2, february: 2, फरवरी: 2, mar: 3, march: 3, मार्च: 3, apr: 4, april: 4, अप्रैल: 4, may: 5, मई: 5, jun: 6, june: 6, जून: 6, jul: 7, july: 7, जुलाई: 7, aug: 8, august: 8, अगस्त: 8, sep: 9, sept: 9, september: 9, सितंबर: 9, सितम्बर: 9, oct: 10, october: 10, अक्टूबर: 10, nov: 11, november: 11, नवंबर: 11, नवम्बर: 11, dec: 12, december: 12, दिसंबर: 12, दिसम्बर: 12 };
  const pad = (n) => String(n).padStart(2, "0");
  const addD = (key, n) => { const d = new Date(key + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dowOf = (key) => new Date(key + "T00:00:00Z").getUTCDay();
  const valid = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d; };

  function parseDate(text, today) {
    const raw = low(text).replace(/(\d)(st|nd|rd|th)\b/g, "$1");
    const y0 = +today.slice(0, 4);
    const nextOr = (m, d) => { let y = y0; if (!valid(y, m, d)) return ""; let k = `${y}-${pad(m)}-${pad(d)}`; if (k < today) { y++; if (!valid(y, m, d)) return ""; k = `${y}-${pad(m)}-${pad(d)}`; } return k; };
    if (/\b(parso|parson|narso)\b|परसों|परसो|day after tomorrow/.test(raw)) return addD(today, 2);
    if (/\b(kal|tomorrow|tmrw|tommorow)\b|(?:^|\s)कल(?:\s|$)/.test(raw)) return addD(today, 1);
    if (/\b(aaj|today)\b|आज/.test(raw)) return today;
    let m = raw.match(/\b(\d{1,2})\s*(?:[/-]|\.)\s*(\d{1,2})(?:\s*(?:[/-]|\.)\s*(\d{2,4}))?\b/);
    if (m && !/:/.test(m[0])) { const d = +m[1], mo = +m[2]; let y = m[3] ? +m[3] : 0; if (y && y < 100) y += 2000; if (y) { return valid(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : ""; } return nextOr(mo, d); }
    for (const [name, mo] of Object.entries(MO)) {
      let r = raw.match(new RegExp("(?:^|[^a-z\\u0900-\\u097f])(\\d{1,2})\\s*(?:ko|ke|ka|को)?\\s*" + name + "(?![a-z])"));
      if (r) { const k = nextOr(mo, +r[1]); if (k) return k; }
      r = raw.match(new RegExp("(?:^|[^a-z\\u0900-\\u097f])" + name + "(?![a-z])\\s*(\\d{1,2})(?!\\d)"));
      if (r) { const k = nextOr(mo, +r[1]); if (k) return k; }
    }
    m = raw.match(/(\d{1,2})\s*(?:tareekh|tarikh|tarik|तारीख|तारिख)/);
    if (m) { const d = +m[1], mo = +today.slice(5, 7); let k = nextOr(mo, d); if (!k || k < today) { const nm = mo === 12 ? 1 : mo + 1; k = nextOr(nm, d); } return k; }
    for (const [name, dw] of Object.entries(WD)) {
      if (new RegExp("(?:^|[^a-z\\u0900-\\u097f])" + name + "(?![a-z\\u0900-\\u097f])").test(raw)) { let diff = (dw - dowOf(today) + 7) % 7; if (diff === 0) diff = 7; return addD(today, diff); }
    }
    return "";
  }

  function parseTime(text, bare) {
    const raw = low(text);
    const part = /(subah|subha|morning|savere|सुबह|सवेरे)/.test(raw) ? "am" : /(shaam|sham|evening|raat|night|शाम|रात)/.test(raw) ? "pm" : /(dopahar|dupahar|afternoon|दोपहर)/.test(raw) ? "noon" : "";
    const fix = (h, mi, mer) => {
      if (mi < 0 || mi > 59 || h < 0 || h > 24) return "";
      if (h === 24) h = 0;
      if (mer === "am") { if (h === 12) h = 0; } else if (mer === "pm") { if (h < 12) h += 12; } else if (mer === "noon") { if (h < 12 && h !== 0) h = h >= 1 && h <= 6 ? h + 12 : h; } else if (h >= 1 && h <= 7) h += 12;
      return h <= 23 ? `${pad(h)}:${pad(mi)}` : "";
    };
    let m = raw.match(/(?:sadhe|saadhe|sade|साढ़े|साढे)\s*(\d{1,2})/); if (m) return fix(+m[1], 30, part || (/(am|pm)/.test(raw) ? (raw.includes("am") ? "am" : "pm") : ""));
    if (/(?:dedh|डेढ़|डेढ)/.test(raw)) return fix(1, 30, part);
    if (/(?:dhai|ढाई)/.test(raw)) return fix(2, 30, part);
    m = raw.match(/(?:sava|sawa|सवा)\s*(\d{1,2})/); if (m) return fix(+m[1], 15, part);
    m = raw.match(/(?:paune|poune|पौने)\s*(\d{1,2})/); if (m) return fix(+m[1] - 1, 45, part);
    m = raw.match(/\b(\d{1,2})\s*[:.]\s*(\d{2})\s*(am|pm|a\.m|p\.m)?/); if (m && (!/\d{1,2}\s*[/-]\s*\d/.test(raw) || m[3])) return fix(+m[1], +m[2], m[3] ? (m[3][0] === "a" ? "am" : "pm") : part);
    m = raw.match(/\b(\d{1,2})\s*(am|pm|a\.m|p\.m)\b/); if (m) return fix(+m[1], 0, m[2][0] === "a" ? "am" : "pm");
    m = raw.match(/\b(\d{1,2})\s*(?:baje|bje|baj|बजे|o'?clock)/) || raw.match(/(\d{1,2})\s*बजे/); if (m) return fix(+m[1], 0, part);
    if (part) { m = raw.match(/(?:subah|subha|morning|shaam|sham|evening|raat|night|dopahar|dupahar|afternoon|सुबह|शाम|रात|दोपहर)\s*(?:ko|ke|mein|me|at)?\s*(\d{1,2})(?![\d/:-])/); if (m) return fix(+m[1], 0, part); }
    if (bare) { m = raw.match(/^\s*(\d{1,2})\s*$/); if (m) return fix(+m[1], 0, part); }
    return "";
  }
  function parseDuration(text) {
    const raw = low(text); let m = raw.match(/(\d+)\s*(?:min|mins|minute|minutes|मिनट)/); if (m) return +m[1];
    m = raw.match(/(\d+(?:\.\d+)?)\s*(?:hour|hours|hr|hrs|ghanta|ghante|घंटा|घंटे)/); if (m) return Math.round(parseFloat(m[1]) * 60);
    return 0;
  }

  /* ---------- concerns ---------- */
  const CONCERN_WORDS = [["Acne", /\b(acne|pimple|pimples|breakout|muhase|muhaase|pimples)\b|मुहांसे|पिंपल/], ["Acne marks / scars", /\b(scar|scars|acne marks|marks|daag|dag)\b|दाग/], ["Pigmentation / dark spots", /\b(pigmentation|dark spots?|melasma|dhabbe|dhabbey|spots)\b|पिगमेंटेशन|धब्बे/], ["Dark circles", /\b(dark circles?|kale ghere)\b|डार्क सर्कल/], ["Wrinkles / fine lines", /\b(wrinkles?|fine lines?|jhurriyan|jhurri)\b|झुर्रियां|झुर्रियाँ/], ["Skin tightening / sagging", /\b(tightening|sagging|loose skin)\b/], ["Open pores", /\b(open pores?|pores?)\b/], ["Dull skin / glow", /\b(dull|glow|glowing|facial)\b/], ["Sun damage / tan", /\b(tan|tanning|sun damage|sunburn)\b/], ["Hair fall", /\b(hair ?fall|hair loss|baal jhad|baal girna|balo ?ka ?girna)\b|बाल झड़|बाल गिर/], ["Hair removal", /\b(hair removal|laser hair)\b/], ["Dandruff", /\b(dandruff|roosi)\b|रूसी/], ["Skin allergy / rash", /\b(allergy|rash|itching|khujli)\b|खुजली/]];
  const concernOf = (text) => { const raw = low(text); for (const [n, re] of CONCERN_WORDS) if (re.test(raw)) return n; return ""; };

  /* ---------- words that are never part of a person's name ---------- */
  const NOISE = new Set([...cs("add new naya nayi naye create register banao bana banado banalo jodo jod likho likh darj generate nikalo book booking schedule fix lagao lagado slot reserve cancel radd hatao reschedule shift move badlo badal postpone prepone appointment appointments client clients patient patients mareez mariz lead leads enquiry inquiry invoice bill rasid payment paisa paise rupaye rupees rs amount advance for ke liye lie ko ka ki se me mein par pe wala wali wale ek koi hai hain hu ho do de dena karo kar kardo kare kijiye kijiye please plz pls phone number mobile no email id gender female male doctor dr dr. with saath sath aur and the a an of to at on in is it my this that new today tomorrow kal aaj parso baje bje am pm subah shaam raat dopahar morning evening night noon afternoon sadhe saadhe dedh dhai sava paune next agle agla agli tareekh tarikh date time at consultation consult procedure procedures treatment session sessions sitting sittings counselling check checkin checkout in out engaged no show noshow done complete completed full poora pura paid received liya liye le lo mila jama upi cash card cheque online gpay phonepe paytm discount off percent chhoot items item product products package with sath jo jisko jisne naam named name called number nambar नंबर फोन नाम नया नई नए क्लाइंट पेशेंट मरीज लीड बुक अपॉइंटमेंट कल आज परसों बजे को का की के से में पर और एक कर दो करो लिए साथ संग"), ...Object.keys(WD).map(NLU.canon), ...Object.keys(MO).map(NLU.canon)]);
  const EXTRA_NOISE = cs("haan han haa ji jee yes yeah ok okay theek thik sahi confirm sure nahi nahin rehne rahne chhodo chhod chodo ruko stop abort diye diya dena liya liye lena mila mile शाम सुबह रात दोपहर साढ़े साढे डेढ़ ढाई बजे परसों हाँ हां ठीक जी रहने छोड़ो नहीं");
const isNoise = (t) => NOISE.has(NLU.canon(t)) || EXTRA_NOISE.has(NLU.canon(t)) || NLU.isStopWord(t) || inSet(YES, t) || inSet(NO, t) || inSet(RECV, t) || /^\d+$/.test(t) || t.length < 2;

  /* ---------- catalogue matching ---------- */
  const SKIPTOK = new Set(["and", "the", "of", "for", "with", "on", "in", "a", "an", "plus", "pack", "package"]);
  const nameToks = (n) => toks(low(n)).filter((w) => w.length >= 2 && !SKIPTOK.has(w));
  function tokenHit(spoken, tok) { const a = NLU.canon(tok); return spoken.some((s) => { const b = NLU.canon(s); return a === b || (b.length >= 3 && a.length >= 3 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 3) || NLU.soundsLike(s, tok) >= 3.2; }); }
  /* best catalogue entries named in the sentence; each one is { entry, hits, used } */
  function matchCatalog(text, catalog) {
    const spoken = toks(low(text)), out = [];
    for (const e of catalog) {
      const nt = nameToks(e.name); if (!nt.length) continue;
      const hit = nt.filter((w) => tokenHit(spoken, w));
      const all = hit.length === nt.length;
      if (all || (nt.length >= 3 && hit.length >= nt.length - 1 && hit.length >= 2)) out.push({ entry: e, hits: hit.length, total: nt.length, all, used: hit });
    }
    out.sort((a, b) => b.hits - a.hits || (b.all ? 1 : 0) - (a.all ? 1 : 0) || a.total - b.total);
    return out;
  }
  function qtyNear(text, entry) {
    const raw = low(text).replace(/(\d),(\d{3})/g, "$1$2"), re = /(\d{1,3})\s*(?:x|×|sessions?|sitting|sittings|qty|pcs?|pieces?|bottles?|units?|baar)\b|\b(?:x|×|qty)\s*(\d{1,3})\b/g; let m, best = 0;
    while ((m = re.exec(raw))) best = +(m[1] || m[2]);
    return best >= 1 && best <= 99 ? best : 1;
  }

  /* ---------- everything in one sentence ----------
     ctx: { today: "YYYY-MM-DD", staff: [{id,name}], procs: [names], catalog: [{kind,name,rate,tax}], asking: "" } */
  const f0Strip = (t) => t.replace(/(?:\+?\s*91[\s-]*)?(?:\d[\s-]?){10,12}/g, " ");
  function fields(text, ctx) {
    const raw = String(text || "").trim(), lower = low(raw), asking = ctx.asking || "";
    const f = { intent: intentOf(raw), lang: NLU.parse(raw).lang, name: "", phone: phoneOf(raw), email: emailOf(raw), gender: genderOf(raw), kind: kindOf(raw), appt_type: "", appt_for: "", doctor_id: "", date: parseDate(raw, ctx.today), time: parseTime(raw, asking === "time"), duration: parseDuration(raw), status: statusOf(raw), items: [], discount: discountOf(raw), amount: amountOf(f0Strip(raw)), full: fullWord(raw), method: methodOf(raw), invoice_no: "", answer: yesNo(raw), abort: abortWord(raw) };
    const used = new Set();
    const spoken = toks(lower);
    // doctor
    for (const s of ctx.staff || []) {
      const parts = nameToks(s.name.replace(/^dr\.?\s*/i, ""));
      const hit = parts.filter((p) => spoken.some((w) => !isNoiseDoctor(w) && NLU.soundsLike(w, p) >= 3));
      const afterDr = spoken.some((w, i) => isNoiseDoctor(w) && parts.some((p) => NLU.soundsLike(spoken[i + 1] || "", p) >= 3));
      if (hit.length && (hit.includes(parts[0]) || afterDr || parts.length === 1)) { f.doctor_id = s.id; hit.forEach((p) => spoken.filter((w) => NLU.soundsLike(w, p) >= 3).forEach((w) => used.add(w))); break; }
    }
    // procedure / concern
    const noDoc = spoken.filter((w) => !used.has(w) && !isNoiseDoctor(w)).join(" ");
    const cat = matchCatalog(noDoc, (ctx.catalog || []).filter((e) => e.kind === "Procedure"));
    const procHit = cat[0];
    if (procHit && !(procHit.hits < 2 && procHit.total >= 3)) { f.appt_for = procHit.entry.name; f.appt_type = "Procedure"; procHit.used.forEach((w) => spoken.forEach((s) => { if (tokenHit([s], w)) used.add(s); })); }
    else { const c = concernOf(raw); if (c) { f.appt_for = c; f.appt_type = "Consultation"; } }
    spoken.forEach((w) => { if (concernOf(w)) used.add(w); });
    if (/\bcounsell?ing\b/.test(lower)) f.appt_type = "Counselling";
    else if (!f.appt_type && /\b(consult|consultation|checkup|check up)\b|कंसल्टेशन/.test(lower)) f.appt_type = "Consultation";
    else if (!f.appt_type && /\b(procedure|treatment|sitting|session)\b|प्रोसीजर|ट्रीटमेंट/.test(lower)) f.appt_type = "Procedure";
    // invoice items
    if (f.intent === "create_invoice" || ctx.asking === "item" || ctx.mode === "create_invoice") {
      const found = matchCatalog(raw, ctx.catalog || []); const taken = new Set();
      for (const h of found) { const key = h.entry.kind + ":" + h.entry.name; if (taken.has(key)) continue; if (!h.all && found.some((o) => o !== h && o.all)) continue; taken.add(key); f.items.push({ kind: h.entry.kind, name: h.entry.name, qty: qtyNear(raw, h.entry), rate: 0, catalog: true }); h.used.forEach((w) => spoken.forEach((s) => { if (tokenHit([s], w)) used.add(s); })); if (f.items.length >= 6) break; }
    }
    f.full = f.full && spoken.some((w) => /^(full|poora|pura|pure|poore|saara|sara|sab|whole|entire|complete|fully|पूरा|पूरी|सारा|सब)$/.test(w) && !used.has(w));
    // invoice number such as SFV/26-27/383 or "invoice 383"
    const im = raw.match(/sfv\s*[/-]?\s*\d{2}\s*[-/]\s*\d{2}\s*[/-]\s*(\d{1,6})/i) || lower.match(/(?:invoice|bill|rasid|इनवॉइस|बिल)\s*(?:no\.?|number|नंबर)?\s*#?\s*(\d{1,6})/);
    if (im) f.invoice_no = im[1];
    // name: what is left
    const left = spoken.filter((w) => !used.has(w) && !isNoise(w) && !(f.method && METHODS.some(([, re]) => re.test(w))) && /^[\p{L}\p{M}'.]+$/u.test(w) && !(f.amount && NLU.canon(w) === "k"));
    const nameLeft = left.filter((w) => !UNIT_THOUSAND.has(NLU.canon(w)) && !UNIT_LAKH.has(NLU.canon(w)));
    f.name = nameLeft.slice(0, 3).map((w) => (NLU.isDev(w) ? w : w[0].toUpperCase() + w.slice(1))).join(" ");
    f.rest = nameLeft.length ? nameLeft.join(" ") : "";
    // a bare answer to "what is the price / how much"
    if ((asking === "amount" || asking === "itemPrice") && !f.amount) { const m = lower.match(/(\d+(?:\.\d+)?)/); if (m && !/^\d{10,}$/.test(m[1])) f.amount = parseFloat(m[1]); }
    // a bare answer to "which doctor" / "what for"
    if (asking === "for" && !f.appt_for) f.appt_for = left.length ? raw.replace(/[.!?]+$/, "").slice(0, 60) : "";
    return f;
  }
  const isNoiseDoctor = (w) => ["dr", "doctor", "डॉक्टर"].includes(w);

  return { intentOf, yesNo, abortWord, phoneOf, emailOf, amountOf, fullWord, methodOf, genderOf, kindOf, statusOf, discountOf, parseDate, parseTime, parseDuration, concernOf, matchCatalog, fields };
})();
