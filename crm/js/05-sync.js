"use strict";
/* ================= shared live data =================
   Every record lives on the server (Postgres). This screen keeps a copy in memory, sends changed
   records to the server a moment after each edit, and asks every few seconds what other people changed.
   A record that someone else changed first is not overwritten: the server copy wins and you are told. */
let DB = null;
let DBV = 0; // bumps on every change, used to refresh cached lookups
const API = "/api/crm";
const COLLS = ["staff", "rooms", "clients", "leads", "appointments", "visits", "invoices", "payments", "procedures", "products", "stock", "vendors", "purchases", "prescriptions", "packages", "clientPackages"];
const SHADOW = new Map(); // "collection:id" -> { v: version on the server, j: JSON we last saw }
let CURSOR = 0;

class AuthError extends Error {}
async function api(path, body) {
  const res = await fetch(API + path, { method: body ? "POST" : "GET", credentials: "same-origin", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 401) throw new AuthError("Your session ended. Please log in again.");
  if (!res.ok) { let m = ""; try { const j = await res.json(); m = j.message || j.error; } catch (e) {} throw new Error(m || "Server error " + res.status); }
  return res.json();
}
function setSaveNote(t, bad) { const e = document.getElementById("savenote"); if (e) { e.textContent = t; e.style.color = bad ? "#EFCCCE" : ""; } }
function settingsDoc() { return { id: "main", clinic: DB.clinic, tags: DB.tags, sources: DB.sources, pulledAt: DB.pulledAt }; }
function applySettings(d) { if (!d) return; DB.clinic = d.clinic || DB.clinic || {}; DB.tags = d.tags || []; DB.sources = d.sources || []; DB.pulledAt = d.pulledAt || DB.pulledAt; }
function shadowSet(c, id, v, data) { SHADOW.set(c + ":" + id, { v, j: JSON.stringify(data) }); }

async function loadDB() {
  const r = await api("/bootstrap");
  DB = { clinic: {}, tags: [], sources: [], pulledAt: "", counters: r.counters || {}, imported: r.imported };
  for (const c of COLLS) DB[c] = [];
  CURSOR = r.cursor || 0;
  for (const [c, list] of Object.entries(r.collections || {})) {
    for (const rec of list) { shadowSet(c, rec.id, rec.v, rec.data); if (c === "settings") applySettings(rec.data); else if (DB[c]) DB[c].push(rec.data); }
  }
}

let saveTimer = null, flushing = false, again = false, retryTimer = null;
function save() {
  DBV++; IX = null;
  clearTimeout(saveTimer); setSaveNote("Saving…");
  saveTimer = setTimeout(flush, 350);
}
/* work out which records differ from what the server has */
function diffOps() {
  const ops = [], seen = new Set();
  for (const c of COLLS.concat(["settings"])) {
    const list = c === "settings" ? [settingsDoc()] : DB[c];
    for (const rec of list) {
      const key = c + ":" + rec.id; seen.add(key);
      const sh = SHADOW.get(key), j = JSON.stringify(rec);
      if (!sh || sh.j !== j) ops.push({ c, id: rec.id, op: "put", data: rec, baseVersion: sh ? sh.v : 0, _j: j });
    }
  }
  for (const [key, sh] of SHADOW) if (!seen.has(key) && !key.startsWith("settings:")) { const i = key.indexOf(":"); ops.push({ c: key.slice(0, i), id: key.slice(i + 1), op: "del", baseVersion: sh.v }); }
  return ops;
}
async function flush() {
  if (flushing) { again = true; return; }
  saveTimer = null; flushing = true; let conflicts = 0; const rejected = [];
  try {
    const ops = diffOps();
    for (let i = 0; i < ops.length; i += 200) {
      const chunk = ops.slice(i, i + 200);
      const res = await api("/save", { ops: chunk.map(({ _j, ...o }) => o) });
      res.results.forEach((r, n) => {
        const op = chunk[n], key = r.c + ":" + r.id;
        if (r.status === "ok") { if (op.op === "del") SHADOW.delete(key); else SHADOW.set(key, { v: r.v, j: op._j }); }
        else if (r.status === "conflict") { conflicts++; adoptServer(r.c, r.id, r.v, r.deleted ? null : r.data); }
        else if (r.status === "rejected") { rejected.push(r.message); replaceLocal(r.c, r.id, null); SHADOW.delete(key); }
      });
    }
    clearTimeout(retryTimer);
    if (conflicts || rejected.length) { IX = null; DBV++; render(); }
    if (conflicts) toast(conflicts + " change" + (conflicts > 1 ? "s were" : " was") + " not saved because someone else changed the same record first. Their version is shown now.", true);
    if (rejected.length) toast(rejected[0], true);
    setSaveNote("Live · shared with the clinic");
  } catch (e) {
    if (e instanceof AuthError) sessionEnded(); else { setSaveNote("Not saved yet. Retrying…", true); retryTimer = setTimeout(flush, 5000); }
  } finally { flushing = false; if (again) { again = false; flush(); } }
}
/* put the server's version of one record into memory */
function replaceLocal(c, id, data) {
  if (c === "settings") { if (data) applySettings(data); return; }
  const list = DB[c]; if (!list) return;
  const i = list.findIndex((x) => x.id === id);
  if (data === null) { if (i >= 0) list.splice(i, 1); } else if (i >= 0) list[i] = data; else list.push(data);
}
function adoptServer(c, id, v, data) {
  replaceLocal(c, id, data);
  if (data === null) SHADOW.delete(c + ":" + id); else shadowSet(c, id, v, data);
}

/* ask what other people changed, every few seconds */
async function poll() {
  if ((document.hidden && !alertsAllowed()) || flushing || saveTimer || !DB) return;
  try {
    const r = await api("/changes?since=" + Math.max(0, CURSOR - 40));
    let changed = false; const adLeads = [];
    for (const ch of r.changes) {
      const key = ch.c + ":" + ch.id, sh = SHADOW.get(key);
      if (sh && sh.v >= ch.v) continue; // already have it (our own save)
      const local = (ch.c === "settings" ? [settingsDoc()] : DB[ch.c] || []).find((x) => x.id === ch.id);
      if (local && sh && JSON.stringify(local) !== sh.j) continue; // we have an unsaved edit of our own; saving will sort it out
      if (ch.c === "leads" && !sh && !ch.deleted && ch.data.source === "Instagram ad") adLeads.push(ch.data);
      if (ch.deleted) { replaceLocal(ch.c, ch.id, null); SHADOW.delete(key); } else { replaceLocal(ch.c, ch.id, ch.data); shadowSet(ch.c, ch.id, ch.v, ch.data); }
      changed = true;
    }
    if (r.cursor > CURSOR) CURSOR = r.cursor;
    if (r.counters) Object.assign(DB.counters, r.counters);
    setSaveNote("Live · shared with the clinic");
    if (adLeads.length) newLeadAlert(adLeads);
    if (changed) {
      DBV++; IX = null;
      const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.closest("#app") && !document.activeElement.dataset.ui;
      if (!modalEl && !/^#\/invoice\//.test(location.hash) && !typing && !calDragging()) render();
    }
  } catch (e) { if (e instanceof AuthError) sessionEnded(); else setSaveNote("Offline. Will keep trying…", true); }
}
function sessionEnded() {
  setSaveNote("Session ended", true);
  if (document.getElementById("sessend")) return;
  const d = document.createElement("div"); d.id = "sessend"; d.className = "veil";
  d.innerHTML = `<div class="modal narrow"><h2>Please log in again</h2><p>Your session ended, so changes cannot be saved yet. Nothing on this screen was lost.</p><div class="actions"><a class="btn primary" href="/clinic/login?next=/clinic/crm" target="_blank" rel="noopener">Log in</a><button class="btn" id="sess-ok">I have logged in</button></div></div>`;
  document.body.appendChild(d);
  document.getElementById("sess-ok").onclick = () => { d.remove(); flush(); };
}
setInterval(poll, 4000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
window.addEventListener("beforeunload", (e) => { if (DB && (saveTimer || flushing)) { e.preventDefault(); e.returnValue = ""; } });

/* numbers: one shared counter on the server so two people never get the same number */
async function nextNo(name) { const r = await api("/next", { name }); DB.counters[name] = r.value; return r.value; }

/* ---------- first-time setup: copy the old data in (only possible once) ---------- */
function importScreen() {
  document.body.innerHTML = `<div style="max-width:560px;margin:60px auto;padding:0 16px"><div class="card"><h2>First-time setup</h2><p>The shared clinic database is empty. Choose the clinic data file to load it. This can only be done once.</p><p class="sub">Use the file <b>db.json</b> from the crm-build folder, or a backup downloaded from the older CRM page.</p><input type="file" id="imp-file" accept=".json,application/json"><p id="imp-msg" class="sub" style="margin-top:12px"></p></div></div>`;
  document.getElementById("imp-file").onchange = async (e) => {
    const msg = document.getElementById("imp-msg"), f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!Array.isArray(d.clients) || !Array.isArray(d.appointments) || !Array.isArray(d.invoices)) throw new Error("This is not a clinic data file.");
      const total = COLLS.reduce((s, c) => s + (d[c] || []).length, 0) + 1; let done = 0;
      const send = async (c, records) => { for (let i = 0; i < records.length; i += 250) { await api("/import", { c, records: records.slice(i, i + 250) }); done += Math.min(250, records.length - i); msg.textContent = "Loading… " + Math.round((done / total) * 100) + "%"; } };
      await send("settings", [{ id: "main", clinic: d.clinic || {}, tags: d.tags || [], sources: d.sources || [], pulledAt: d.pulledAt || new Date().toISOString() }]);
      for (const c of COLLS) await send(c, (d[c] || []).filter((r) => r && r.id));
      await api("/import", { finish: true, counters: { client: (d.counters || {}).client || 0, invoice: (d.counters || {}).invoice || 0, purchase: Math.max((d.counters || {}).purchase || 0, (d.purchases || []).length) } });
      msg.textContent = "Done. Opening Kaiceo…"; setTimeout(() => location.reload(), 600);
    } catch (er) { msg.style.color = "var(--red)"; msg.textContent = er.message + " You can choose the file again."; }
  };
}
