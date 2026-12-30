"use strict";
/* ================= leads by stage, bulk messages, and bringing the old history across ================= */
const STAGES = [["open", "To call"], ["interested", "Interested"], ["confirmed", "Confirmed"], ["contacted", "Contacted"], ["not_interested", "Not interested"]];
const LD = { stage: "open", source: "", find: "", campaigns: [], count: null, progress: "" };

function leadRows() {
  const q = LD.find.toLowerCase();
  return DB.leads.filter((l) => l.stage === LD.stage && (!LD.source || l.source === LD.source) && (!q || (l.firstName + " " + l.phone + " " + l.interest).toLowerCase().includes(q)));
}
function leadTable() {
  const list = leadRows();
  const rows = list.slice(0, 200).map((l) => `<tr><td><b class="ink">${esc(l.firstName)}</b><br><small class="muted">${esc(l.phone)}</small></td><td class="wrap">${esc(l.aiNote || l.notes)}${l.interest ? `<br><small class="muted">${esc(l.interest)}</small>` : ""}</td><td>${esc(l.source)}<br><small class="muted">${fmtDate(l.createdAt)}</small></td>
    <td class="nowrap"><a class="btn small" href="tel:+91${esc(l.phone)}">Call</a> <button class="btn small" data-act="ldchat" data-id="${esc(l.phone)}">WhatsApp</button></td>
    <td><select data-stage="${esc(l.phone)}">${STAGES.map(([k, label]) => `<option value="${k}" ${k === l.stage ? "selected" : ""}>${label}</option>`).join("")}</select></td></tr>`).join("");
  return rows ? `<table class="t plain"><thead><tr><th>Person</th><th>What they want</th><th>Source</th><th></th><th>Stage</th></tr></thead><tbody>${rows}</tbody></table>${list.length > 200 ? `<p class="sub">Showing 200 of ${list.length}. Search to find others.</p>` : ""}` : '<div class="empty">No one here</div>';
}
function pageLeads() {
  const sources = [...new Set(DB.leads.map((l) => l.source))].sort();
  return `<div class="pagehead"><h1>Leads</h1><span class="sub">${DB.leads.length} people</span><span class="grow"></span><button class="btn small" data-act="ldimport">Import from Grexa</button><input type="file" id="ld-file" accept="application/json,.json" hidden></div>
    <p class="sub">${esc(LD.progress)}</p>
    <div class="wa-chips">${STAGES.map(([k, label]) => `<button type="button" class="btn small ${LD.stage === k ? "primary" : ""}" data-act="ldstage" data-v="${k}">${label} ${DB.leads.filter((l) => l.stage === k).length}</button>`).join("")}
    <select id="ld-source"><option value="">All sources</option>${sources.map((s) => `<option ${s === LD.source ? "selected" : ""}>${esc(s)}</option>`).join("")}</select><input id="ld-find" placeholder="Search" value="${esc(LD.find)}"></div>
    <div class="card" style="overflow:auto" id="ld-table">${leadTable()}</div>`;
}
ACT.ldstage = (el) => { LD.stage = el.dataset.v; render(); };
ACT.ldchat = (el) => {
  const chat = (WA.list ? WA.list.chats : []).find((c) => c.phone.slice(-10) === el.dataset.id);
  if (!chat) return window.open("https://wa.me/91" + el.dataset.id, "_blank", "noopener");
  WA.phone = chat.phone; WA.tab = "inbox"; WA.filter = "all"; tab = "chats"; render();
};

/* ---------- a new ad lead is noticed on any tab while the page is open ---------- */
let ldSeen = null, ldNew = 0;
const ldButton = () => (ldNew ? "Leads (" + ldNew + ")" : "Leads");
async function ldWatch() {
  try {
    const { leads } = await api("/leads");
    const added = ldSeen ? leads.filter((l) => l.source === "Instagram ad" && !ldSeen.has(l.phone)) : [];
    ldSeen = new Set(leads.map((l) => l.phone));
    if (!added.length) return;
    DB.leads = leads;
    const title = added.length === 1 ? "New lead: " + (added[0].firstName || added[0].phone) : added.length + " new leads";
    toast(title);
    if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body: added.length === 1 ? added[0].interest || "From an ad" : "Open Leads to see them", tag: "lead" });
    if (tab !== "leads") ldNew += added.length;
    else if (!/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) render();
    const b = $('[data-tab="leads"]'); if (b) b.textContent = ldButton();
  } catch (e) {}
}
setInterval(ldWatch, 30000); setTimeout(ldWatch, 4000);

/* ---------- the Grexa file saved on 25 December ---------- */
async function importGrexa(file) {
  const data = JSON.parse(await file.text());
  const leads = Object.entries(data.leads || {}).flatMap(([stage, list]) => list.map((row) => ({ stage, row })));
  const messages = [];
  for (const c of data.conversations || []) {
    const who = c.customerData || {};
    for (const m of (data.history || {})[c.cId] || []) messages.push({ phone: who.phone || "", name: who.name || "", m: { _id: m._id, role: m.role, content: m.content, sent_at: m.sent_at, cOn: m.cOn, media: m.media ? { type: m.media.type } : undefined } });
  }
  const step = async (body, label) => { LD.progress = label; render(); await api("/import", body); };
  for (let i = 0; i < leads.length; i += 100) await step({ leads: leads.slice(i, i + 100) }, `Importing leads ${Math.min(i + 100, leads.length)} of ${leads.length}`);
  for (let i = 0; i < messages.length; i += 300) await step({ messages: messages.slice(i, i + 300) }, `Importing messages ${Math.min(i + 300, messages.length)} of ${messages.length}. Keep this page open.`);
  LD.progress = `Done: ${leads.length} leads and ${messages.length} messages from Grexa.`;
  await loadLeads(); render();
}
ACT.ldimport = () => $("#ld-file").click();

/* ---------- bulk messages ---------- */
async function loadCampaigns() {
  try { LD.campaigns = (await api("/campaigns")).campaigns; } catch (e) { toast(e.message, true); }
}
function pageCampaigns() {
  const rows = LD.campaigns.map((c) => `<tr><td><b class="ink">${esc(c.name)}</b><br><small class="muted">${esc(c.template)}</small></td><td>${c.total}</td><td>${c.sent}</td><td>${c.delivered}</td><td>${c.read}</td><td>${c.failed}</td><td class="nowrap">${fmtDT(c.at)}</td></tr>`).join("");
  return `<div class="pagehead"><h1>Campaigns</h1><span class="sub">Sends an approved WhatsApp template to leads. Meta charges for each message.</span></div>
    <div class="card"><form data-campaign><div class="field"><label>Campaign name</label><input id="cp-name" required maxlength="80"></div>
      <div class="field"><label>Approved template name</label><input id="cp-template" required placeholder="lead_welcome" pattern="[a-z0-9_]+"></div>
      <div class="field"><label>Template language code</label><input id="cp-lang" value="en" maxlength="5"></div>
      <p><label><input type="checkbox" id="cp-withname"> The template has one blank, for the first name</label></p>
      <p>Send to: ${STAGES.map(([k, label]) => `<label style="margin-right:12px"><input type="checkbox" name="cp-stage" value="${k}" ${k === "open" || k === "interested" ? "checked" : ""}> ${label}</label>`).join("")}</p>
      <div class="actions"><button class="btn primary">Check audience and send</button></div></form></div>
    <p class="sub">People who asked to stop are left out, nobody gets two bulk messages in a week, and one send reaches 200 people at most.</p>
    <div class="card" style="overflow:auto">${rows ? `<table class="t plain"><thead><tr><th>Campaign</th><th>People</th><th>Sent</th><th>Delivered</th><th>Read</th><th>Failed</th><th>When</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="empty">No campaigns yet</div>'}</div>`;
}
document.addEventListener("submit", async (e) => {
  if (!e.target.closest("[data-campaign]")) return;
  e.preventDefault();
  const body = { name: $("#cp-name").value, template: $("#cp-template").value.trim(), language: $("#cp-lang").value.trim(), withName: $("#cp-withname").checked, stages: $$("[name=cp-stage]").filter((x) => x.checked).map((x) => x.value) };
  try {
    const { count } = await api("/campaigns", { ...body, action: "count" });
    if (!count) return toast("Nobody to send to", true);
    confirmBox(`Send "${body.template}" to ${count} people? Meta charges for each message.`, async () => {
      try { await api("/campaigns", { ...body, action: "send" }); toast("Sending"); await loadCampaigns(); render(); } catch (er) { toast(er.message, true); }
    }, "Send");
  } catch (er) { toast(er.message, true); }
});
document.addEventListener("change", async (e) => {
  if (e.target.id === "ld-source") { LD.source = e.target.value; render(); }
  if (e.target.id === "ld-file" && e.target.files[0]) {
    try { await importGrexa(e.target.files[0]); } catch (er) { LD.progress = "Import stopped: " + er.message + ". It is safe to run again."; render(); }
  }
  if (e.target.dataset && e.target.dataset.stage) {
    try {
      await api("/leads", { phone: e.target.dataset.stage, stage: e.target.value });
      DB.leads.find((l) => l.phone === e.target.dataset.stage).stage = e.target.value; toast("Moved"); render();
    } catch (er) { toast(er.message, true); }
  }
});
document.addEventListener("input", (e) => { if (e.target.id === "ld-find") { LD.find = e.target.value; document.getElementById("ld-table").innerHTML = leadTable(); } });
