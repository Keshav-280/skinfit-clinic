"use strict";
/* ================= WhatsApp test page: separate from the CRM, with its own test list of leads =================
   Uses the CRM's small helpers (00-core.js). Nothing here reads or changes CRM records. */
let DB = { clients: [], leads: [] };
let tab = "chats";
const API = "/api/whatsapp";
class AuthError extends Error {}
async function api(path, body) {
  const res = await fetch(API + path, { method: body ? "POST" : "GET", credentials: "same-origin", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 401) throw new AuthError("Your session ended. Reload the page and log in again.");
  if (!res.ok) { let m = ""; try { const j = await res.json(); m = j.message || j.error; } catch (e) {} throw new Error(m || "Server error " + res.status); }
  return res.json();
}

async function loadLeads() {
  try { DB = { clients: [], leads: (await api("/leads")).leads }; } catch (e) { toast(e.message, true); }
}
function pageLeads() {
  const rows = DB.leads.map((l) => `<tr><td><b class="ink">${esc(clientName(l))}</b></td><td>${esc(l.phone)}</td><td class="wrap">${esc(l.interest)}</td><td>${esc(l.source)}</td><td class="wrap">${esc(l.notes)}</td><td class="nowrap">${fmtDate(l.createdAt)}</td></tr>`).join("");
  return `<div class="pagehead"><h1>Test leads</h1><span class="sub">${DB.leads.length} people. Kept apart from the CRM.</span></div>
    <div class="card" style="overflow:auto">${rows ? `<table class="t plain"><thead><tr><th>Name</th><th>Phone</th><th>Interested in</th><th>Source</th><th>Notes</th><th>Added</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="empty">No leads yet</div>'}</div>`;
}

function render() {
  const main = $("#app"); if (!main) return;
  main.innerHTML = (tab === "leads" ? pageLeads() : pageChats());
  $$("[data-tab]").forEach((b) => { b.classList.toggle("primary", b.dataset.tab === tab); });
  placeSegs(false);
}
document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-tab]");
  if (t) { tab = t.dataset.tab; if (tab === "leads") await loadLeads(); render(); return; }
  const a = e.target.closest("[data-act]");
  if (a && ACT[a.dataset.act]) ACT[a.dataset.act](a, e);
});

(async function boot() {
  document.body.innerHTML = `<header class="topbar" style="gap:10px"><img src="/branding/skinfit-wellness-logo.svg" alt="SkinFit Wellness" style="height:34px">
    <span class="chip"><small>Test page</small><b>WhatsApp</b></span><span style="flex:1"></span><button class="btn small" data-tab="chats">WhatsApp</button><button class="btn small" data-tab="leads">Test leads</button></header>
    <main id="app" style="padding:20px;max-width:1200px;margin:0 auto"></main>`;
  await loadLeads(); render();
})();
