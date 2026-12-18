"use strict";
/* ================= reading the ad-leads spreadsheet (CSV), pure code so it can be tested =================
   The lead sheet has tabs with and without a header row, so each cell is recognised by what it holds. */
const LEADS = (() => {
  function csv(text) {
    const rows = []; let row = [], cell = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch; }
      else if (ch === '"') quoted = true;
      else if (ch === ",") { row.push(cell); cell = ""; }
      else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else if (ch !== "\r") cell += ch;
    }
    row.push(cell); rows.push(row);
    return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
  }
  function phoneOf(v) {
    if (!/^(p:)?\+?[\d\s-]{10,16}$/i.test(v)) return "";
    const d = v.replace(/\D/g, "");
    return d.length === 10 || (d.length === 12 && d.startsWith("91")) || (d.length === 11 && d.startsWith("0")) ? d.slice(-10) : "";
  }
  const CONCERN = /acne|pimple|pigment|dark spot|hair|laser|lhr|ageing|aging|wrinkle|weight|sculpt|glow|skin/i;
  const CLINIC = /koramangala|richmond/i;
  const PAST = /^(yes|no),/i;
  const CALL = /whatsapp me|morning \(|afternoon \(|evening \(/i;
  /* the form exports day/month/year; a month above 12 means it was the other way round */
  function dateOf(v, now) {
    let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
    let y, mo, d;
    if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
    else if ((m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) { d = +m[1]; mo = +m[2]; y = +m[3]; if (mo > 12) [d, mo] = [mo, d]; }
    else return "";
    const t = new Date(Date.UTC(y, mo - 1, d, 6, 30));
    return t.getUTCMonth() === mo - 1 && t <= now ? t.toISOString() : "";
  }
  /* one tab -> list of people */
  const read = (text, now = new Date()) => readRows(csv(text), now);
  function readRows(cells, now = new Date()) {
    const rows = cells.map((r) => r.map((c) => String(c ?? "").trim())).filter((r) => r.some(Boolean)); if (!rows.length) return { people: [], skipped: 0 };
    const hasHeader = !rows[0].some(phoneOf);
    const head = hasHeader ? rows[0].map((h) => h.toLowerCase()) : [];
    const col = (re) => head.findIndex((h) => re.test(h));
    const at = { name: col(/^name$|full.?name/), phone: col(/ph|mobile|number/), remarks: col(/remark/), next: col(/next step/), booked: col(/booked appointment/) };
    const people = []; let skipped = 0;
    for (const r of rows.slice(hasHeader ? 1 : 0)) {
      let p = at.phone >= 0 && phoneOf(r[at.phone] || "") ? at.phone : r.findIndex(phoneOf);
      if (p < 0) { if (r.filter(Boolean).length > 1) skipped++; continue; }
      const left = r[at.name >= 0 ? at.name : p - 1] || "";
      const name = /\p{L}/u.test(left) && !CONCERN.test(left) && !CLINIC.test(left) && !PAST.test(left) && !CALL.test(left) ? left.replace(/\s+/g, " ") : "";
      const find = (re) => r.find((c, i) => i < p && c !== left && re.test(c)) || "";
      const concern = r.find((c, i) => i < p && c !== left && CONCERN.test(c) && !PAST.test(c)) || "";
      const notes = [["Clinic", find(CLINIC)], ["Past treatment", find(PAST)], ["Preferred call time", find(CALL)], ["Status", r[at.remarks]], ["Next step", r[at.next]], ["Marked booked in sheet", /^yes$/i.test(r[at.booked] || "") ? "yes" : ""]]
        .filter(([, v]) => v).map(([k, v]) => k + ": " + v).join(". ");
      people.push({ name, phone: phoneOf(r[p]), interest: concern, notes, createdAt: r.map((c) => dateOf(c, now)).find(Boolean) || "" });
    }
    return { people, skipped };
  }
  /* people from several tabs -> the ones not already known; details from every tab are kept */
  function fresh(people, knownPhones) {
    const out = new Map(); let already = 0;
    for (const x of people) {
      if (knownPhones.has(x.phone)) { already++; continue; }
      const have = out.get(x.phone);
      if (!have) { out.set(x.phone, { ...x }); continue; }
      have.name = have.name || x.name; have.interest = have.interest || x.interest;
      if (x.createdAt && (!have.createdAt || x.createdAt < have.createdAt)) have.createdAt = x.createdAt;
      if (x.notes && !have.notes.includes(x.notes)) have.notes = [have.notes, x.notes].filter(Boolean).join(" | ");
    }
    return { add: [...out.values()], already };
  }
  return { csv, read, readRows, fresh, phoneOf };
})();
