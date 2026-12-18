"use strict";
/* ================= understanding a question in Hindi, Hinglish or English =================
   Plain rules and word lists, no AI service: the same question always gives the same reading, and the
   numbers in the answer are calculated from the clinic data, never guessed.
   Works on Devanagari (what voice typing writes in Hindi mode) and on Roman Hinglish (what people type). */
const NLU = (() => {
  const isDev = (s) => /[ऀ-ॿ]/.test(s);
  const asciiDigits = (s) => s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));

  /* Devanagari spelling varies a lot between speech engines: fold the common differences together */
  const canonDev = (s) => s.replace(/़/g, "").replace(/ी/g, "ि").replace(/ू/g, "ु").replace(/[ँं]/g, "न").replace(/ै/g, "े").replace(/ौ/g, "ो").replace(/ण/g, "न").replace(/ॉ/g, "ा").replace(/ऑ/g, "आ").replace(/[ृ]/g, "रि");
  /* Roman Hinglish: fold double vowels and doubled letters (paisa/paise, gyi/gayi are handled by word lists) */
  const canonRoman = (s) => s.toLowerCase().replace(/aa/g, "a").replace(/ee/g, "i").replace(/oo/g, "u").replace(/ii/g, "i").replace(/(.)\1+/g, "$1");
  const canon = (s) => (isDev(s) ? canonDev(s) : canonRoman(s));

  /* rough sound of a name, so "प्रिया फ्रांसिस" and "Priya Francis" can be matched */
  const DEVC = { "क": "k", "ख": "k", "ग": "g", "घ": "g", "च": "c", "छ": "c", "ज": "j", "झ": "j", "ट": "t", "ठ": "t", "ड": "d", "ढ": "d", "त": "t", "थ": "t", "द": "d", "ध": "d", "न": "n", "ण": "n", "प": "p", "फ": "f", "ब": "b", "भ": "b", "म": "m", "र": "r", "ल": "l", "व": "v", "श": "s", "ष": "s", "स": "s", "ं": "n", "ँ": "n", "ङ": "n", "ञ": "n" };
  function skeleton(word) {
    let w = asciiDigits(String(word).toLowerCase());
    if (isDev(w)) return [...w].map((ch) => DEVC[ch] || "").join("").replace(/(.)\1+/g, "$1");
    w = w.replace(/[^a-z]/g, "").replace(/ph/g, "f").replace(/sh/g, "s").replace(/ch/g, "C").replace(/kh/g, "k").replace(/gh/g, "g").replace(/th/g, "t").replace(/dh/g, "d").replace(/bh/g, "b").replace(/jh/g, "j")
      .replace(/ck/g, "k").replace(/q/g, "k").replace(/x/g, "ks").replace(/w/g, "v").replace(/z/g, "j").replace(/c/g, "k").replace(/C/g, "c").replace(/[aeiouhy]/g, "");
    return w.replace(/(.)\1+/g, "$1");
  }
  function distance(a, b) {
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
    return prev[n];
  }
  /* Devanagari to Roman letters, roughly as it is said (the last "a" of a word is not said) */
  const DEVR = { "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n", "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n", "प": "p", "फ": "f", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h" };
  const DEVV = { "अ": "a", "आ": "a", "इ": "i", "ई": "i", "उ": "u", "ऊ": "u", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o", "ऋ": "ri" };
  const DEVM = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ृ": "ri" };
  function romanize(word) {
    const ch = [...word.replace(/\u093C/g, "")]; let out = "";
    for (let i = 0; i < ch.length; i++) {
      const c = ch[i];
      if (DEVR[c]) { const nx = ch[i + 1]; if (DEVM[nx]) { out += DEVR[c] + DEVM[nx]; i++; } else if (nx === "\u094D") { out += DEVR[c]; i++; } else if (nx !== undefined && (DEVR[nx] || DEVV[nx])) out += DEVR[c] + "a"; else out += DEVR[c]; }
      else if (DEVV[c]) out += DEVV[c]; else if (c === "ं" || c === "ँ") out += "n";
    }
    return out;
  }
  /* a name as it sounds, with Roman spelling habits folded together (francis/fransis, priya/pria) */
  function fullKey(word) {
    let w = isDev(word) ? romanize(asciiDigits(word)) : asciiDigits(word).toLowerCase();
    w = w.replace(/[^a-z]/g, "").replace(/ph/g, "f").replace(/sh/g, "s").replace(/ch/g, "C").replace(/c(?=[eiy])/g, "s").replace(/c/g, "k").replace(/C/g, "c").replace(/ck/g, "k").replace(/q/g, "k").replace(/x/g, "ks").replace(/w/g, "v").replace(/z/g, "j")
      .replace(/kh/g, "k").replace(/gh/g, "g").replace(/th/g, "t").replace(/dh/g, "d").replace(/bh/g, "b").replace(/jh/g, "j").replace(/ee/g, "i").replace(/oo/g, "u").replace(/aa/g, "a");
    return w.replace(/(.)\1+/g, "$1");
  }
  /* how well does a spoken or typed word match a name part? 0 = not at all, higher = closer */
  function soundsLike(token, namePart) {
    const t = token.toLowerCase(), p = namePart.toLowerCase();
    if (t === p) return 4;
    if (t.length >= 3 && !isDev(t) && p.startsWith(t)) return 3;
    const a = skeleton(t), b = skeleton(p);
    if (a.length < 2 || b.length < 2) return 0;
    const ka = fullKey(t), kb = fullKey(p), ratio = distance(ka, kb) / Math.max(ka.length, kb.length);
    if (ka === kb) return 3.2;
    if (a === b && ratio <= 0.55) return 2 + (1 - ratio);
    if (Math.min(a.length, b.length) >= 4 && distance(a, b) <= 1 && ratio <= 0.5) return 1 + (1 - ratio) * 0.5;
    return 0;
  }

  /* ---------- word lists (Roman and Devanagari together) ---------- */
  const W = (s) => s.split(/\s+/).filter(Boolean);
  const FACET_WORDS = {
    procedures: W("procedure procedures prosijar prosijars process treatment treatments treatement ilaj ilaaj sitting sittings session sessions प्रोसीजर प्रोसिजर प्रोसीजर्स प्रोसिजर्स प्रोसीज़र ट्रीटमेंट ट्रीटमेंट्स इलाज सेशन सेशन्स सिटिंग सिटिंग्स"),
    paid: W("paid received collected bhugtan jama diya diye chuka chuke chuki bhar deposit भुगतान जमा दिया दिए चुका चुके चुकी भर प्राप्त"),
    payment: W("payment payments pement paise paisa paisay rupaye rupay rupees rupee amount रुपये रुपए पैसे पैसा पेमेंट पेमेंट्स राशि रकम"),
    pending: W("pending baaki baki bakaya baqi due dues outstanding balance remaining bacha bachi bache rehta rehti shesh बाकी बकाया पेंडिंग शेष बचा बची बचे रहता रहती"),
    billed: W("total kul bill billed billing bilkul कुल टोटल बिल बिलिंग"),
    visits: W("visit visits vizit aaya aaye aayi aaya-hai visited kitni-baar आया आए आई विज़िट विजिट"),
    last: W("last aakhri akhri aakhiri pichli pichla latest recent आखिरी आख़िरी पिछली पिछला लास्ट"),
    next: W("next agla agli agle upcoming अगला अगली अगले नेक्स्ट"),
    appointments: W("appointment appointments apointment apointments booking bookings slot slots अपॉइंटमेंट अपोइंटमेंट अपॉइंटमेंट्स बुकिंग"),
    consultations: W("consultation consultations consult consulting कंसल्टेशन कन्सल्टेशन"),
    products: W("product products dawai dawa dawaai medicine medicines cream serum sunscreen kharida khareeda प्रोडक्ट प्रोडक्ट्स दवा दवाई दवाइयाँ क्रीम सीरम खरीदा"),
    packages: W("package packages pack packs पैकेज पैकेजेस"),
    phone: W("phone number mobile contact no नंबर फोन फ़ोन मोबाइल संपर्क"),
    email: W("email mail ईमेल मेल"),
    address: W("address pata location पता पते"),
    invoices: W("invoice invoices bills rasid receipt receipts इनवॉइस इनवोइस रसीद"),
    doctor: W("doctor dr therapist doc डॉक्टर थेरेपिस्ट"),
    revenue: W("revenue income kamai kamaya kamayi collection sales sale turnover earning earnings रेवेन्यू कमाई कमाया बिक्री आमदनी"),
    leads: W("lead leads enquiry enquiries inquiry लीड लीड्स पूछताछ"),
    stock: W("stock inventory expiry expire expired reorder स्टॉक एक्सपायरी"),
    people: W("patients clients mareez mariz marij log customers मरीज़ मरीज क्लाइंट्स पेशेंट्स"),
    who: W("kaun kaunsa kaun-kaun kis kisne कौन किसने"),
  };
  const PRONOUNS = W("iska iski iske inka inki inke unka unki unke uska uski uske isne usne inhone unhone is-patient this-patient his her their he she इसका इसकी इसके इनका इनकी इनके उनका उनकी उनके उसका उसकी उसके इसने उसने इन्होंने उन्होंने");
  const PRONOUN_PHRASES = ["is patient", "iss patient", "yeh patient", "ye patient", "is client", "iss client", "yeh client", "is mareez", "this patient", "this client", "इस पेशेंट", "इस मरीज", "इस मरीज़", "इस क्लाइंट", "यह पेशेंट", "यह मरीज", "ये पेशेंट", "ये मरीज", "ye mareez", "is mariz", "is marij"];
  const PERIODS = [
    ["lastmonth", ["pichle mahine", "pichhle mahine", "last month", "पिछले महीने", "पिछले माह", "beete mahine"]],
    ["lastweek", ["pichle hafte", "pichhle hafte", "last week", "पिछले हफ्ते", "पिछले सप्ताह"]],
    ["month", ["is mahine", "iss mahine", "this month", "is month", "इस महीने", "इस माह", "mahine ka", "महीने का"]],
    ["week", ["is hafte", "iss hafte", "this week", "is week", "इस हफ्ते", "इस सप्ताह"]],
    ["year", ["is saal", "iss saal", "this year", "इस साल", "इस वर्ष"]],
    ["today", ["aaj", "today", "आज", "abhi aaj"]],
    ["all", ["ab tak", "abhi tak", "till now", "so far", "overall", "sab", "total", "अब तक", "अभी तक", "कुल", "ever", "lifetime"]],
  ];
  const PAST = W("tha thi the hua hui hue gaya gayi gaye liya liye diya diye huye bita beeta बीता था थी थे हुआ हुई हुए गया गयी गए");
  const COMMON_STOP = W(`ne ka ki ke ko se me mein mai main hai hain ho hu hun hoon gya gyi gye gaya gayi gaye hogya hogyi tak abhi kitne kitna kitni kitnay kya kyaa kab kaise kaun bata bataiye batao batayiye bataye dikhao dikha dikhaye de do dijiye dena please plz pls mujhe mujhko hume humein aur or and the of for how many much what whats show tell me has have had taken did does is are was were this that these those with to in on at by my our it its
    ne-ka par pe wala wali wale liye le li lo lena kar kare karo kiya kiye hua hui hue bhi nahi nahin koi kuch sab saare saari sabhi jo jisne tha thi the raha rahi rahe wo woh ye yeh iss uss ab aap tum ji
    ने का की के को से में है हैं हो हूँ गया गयी गई गए कितने कितना कितनी क्या कब कैसे बता बताइए बताओ दिखाओ दीजिए दो कृपया मुझे और या इस उस यह ये वह वो पर वाला वाली वाले लिए ले ली लो किया किये हुआ हुई हुए भी नहीं कोई कुछ सभी जो था थी थे रहा रही रहे अब आप जी तक अभी
    which who whom where when low high any list there their from about into out so far now up down most more less top best check give get need tell kya kitna kitni
    patient patients client clients mareez mariz marij customer मरीज़ मरीज पेशेंट क्लाइंट`);

  const FACET_CANON = {}; // canon(word) -> facet
  for (const [facet, words] of Object.entries(FACET_WORDS)) for (const w of words) FACET_CANON[canon(w)] = facet;
  const STOP = new Set(COMMON_STOP.map(canon));
  const PRON = new Set(PRONOUNS.map(canon));
  const HINGLISH_MARKERS = new Set(W("ne ka ki ke ko kitne kitna kitni hai hain ho gyi gya gayi gaya batao bata bataiye dikhao liye le abhi tak aaj kal wala nahi kya kab kaun mein se par mujhe iska uska inka unka baaki baki pichle pichhle mahine hafte saal karo kardo banao bana naya nayi lagao baje shaam subah parso dopahar haan rehne diye").map(canon));

  function tokenize(text) {
    const t = asciiDigits(String(text)).toLowerCase().replace(/[₹]/g, " rupees ").replace(/[.,;:!?'"“”‘’()\[\]{}|/\\+*=<>_~`^%$#@&-]/g, " ").replace(/\s+/g, " ").trim();
    return t ? t.split(" ") : [];
  }
  const detectLang = (text, tokens) => (isDev(text) ? "hi" : tokens.some((t) => HINGLISH_MARKERS.has(canon(t))) ? "hl" : "en");

  function facetOf(token) {
    const c = canon(token);
    if (FACET_CANON[c]) return FACET_CANON[c];
    if (!isDev(token) && c.length >= 6) { for (const k in FACET_CANON) if (k.length >= 6 && !isDev(k) && distance(c, k) <= 1) return FACET_CANON[k]; } // small typing slips
    return "";
  }

  function parse(text) {
    const raw = String(text || "").trim();
    const tokens = tokenize(raw), joined = " " + tokens.map(canon).join(" ") + " ";
    const facets = new Set(), lang = detectLang(raw, tokens);
    for (const t of tokens) { const f = facetOf(t); if (f) facets.add(f); }
    // two-word cues
    if (/ ho (gyi|gayi|gai|gaya|gaye|gya|gye)/.test(joined.replace(/ gyi/g, " gyi")) || /हो (गयी|गई|गया|गए)/.test(raw)) facets.add("paid");
    if (/ de (diya|diye)/.test(joined) || /कितनी बार|kitni baar|kitne baar/.test(raw.toLowerCase())) facets.add("visits");
    if (/baaki|bakaya|baki/.test(raw.toLowerCase().replace(/aa/g, "a")) ) facets.add("pending");
    // pronoun (this patient / iska / उसका)
    const lower = raw.toLowerCase();
    let pronoun = PRONOUN_PHRASES.some((p) => lower.includes(p)) || tokens.some((t) => PRON.has(canon(t)));
    // period
    let period = null;
    for (const [name, cues] of PERIODS) { if (cues.some((c) => (isDev(c) ? lower.includes(c) : joined.includes(" " + canon(c) + " ")))) { period = name; break; } }
    if (!period && tokens.some((t) => ["kal", "कल", "tomorrow", "yesterday"].includes(t))) {
      const past = tokens.some((t) => PAST.map(canon).includes(canon(t))) || tokens.includes("yesterday");
      period = tokens.includes("tomorrow") ? "tomorrow" : past ? "yesterday" : "tomorrow";
    }
    // a phone number
    const digitsOnly = (asciiDigits(raw).match(/\d[\d\s-]{5,}\d/) || [""])[0].replace(/\D/g, "");
    const phone = digitsOnly.length >= 6 ? digitsOnly : "";
    // name words: whatever is left after the question words
    const nameTokens = tokens.filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !STOP.has(canon(t)) && !FACET_CANON[canon(t)] && !PRON.has(canon(t)) && !PERIODS.some(([, cues]) => cues.includes(t)) && !["aaj", "आज", "kal", "कल", "today", "tomorrow", "yesterday", "month", "mahine", "महीने", "hafte", "हफ्ते", "saal", "साल"].includes(t));
    const list = /\b(list|dikhao|dikha|batao|show|names?|naam|kaun ?kaun)\b/.test(lower) || /दिखाओ|नाम|कौन कौन|सूची/.test(raw);
    return { raw, lang, tokens, facets: [...facets], period, pronoun, phone, nameTokens, list };
  }

  return { parse, skeleton, soundsLike, distance, isDev, canon, tokenize, romanize, fullKey, isStopWord: (t) => STOP.has(canon(t)) };
})();
