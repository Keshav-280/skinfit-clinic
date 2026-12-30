"use strict";
/* ================= WhatsApp inside Kaiceo =================
   The inbox itself is lab/chats.js (also used by the test page); this file joins it to clients, leads and appointments. */
let waPhones = new Map(); // last ten digits -> the chat's phone number

/* called by the inbox every time it has looked at the chats: keep the menu count up to date */
function waSeenHook(chats) {
  waPhones = new Map(chats.map((c) => [c.phone.slice(-10), c.phone]));
  const badge = $('a[data-nav="whatsapp"] .badge'); if (badge) { badge.textContent = WA.unread || ""; badge.hidden = !WA.unread; }
}

/* who is this chat with, and what can be done about it */
function waContext(chat) {
  const ten = chat.phone.slice(-10);
  const client = DB.clients.find((x) => phone10(x.phone) === ten);
  const lead = client ? null : DB.leads.find((x) => phone10(x.phone) === ten);
  const now = new Date().toISOString();
  const next = DB.appointments.filter((a) => a.status !== "cancelled" && a.start > now && (client ? a.clientId === client.id : lead && a.leadId === lead.id)).sort((a, b) => a.start.localeCompare(b.start))[0];
  const when = next ? `<span class="tag info">Next: ${fmtDate(next.start)}, ${fmtTime(next.start)}</span>` : "";
  const who = client ? `<span class="tag good">Client</span><a class="btn small" href="#/client/${client.id}">Open profile</a><button class="btn small" data-act="bookfor" data-id="c:${client.id}">Book appointment</button>`
    : lead ? `<span class="tag info">Lead</span><button class="btn small" data-act="editlead" data-id="${lead.id}">Lead details</button><button class="btn small" data-act="bookfor" data-id="l:${lead.id}">Book appointment</button>`
    : `<button class="btn small" data-act="wanewlead" data-id="${esc(chat.phone)}">Add as lead</button>`;
  return `<div class="wa-switches" style="margin-bottom:8px">${who}${when}</div>`;
}
ACT.wanewlead = (el) => {
  const chat = WA.open && WA.open.chat;
  leadForm({ preset: { phone: el.dataset.id.slice(-10), firstName: chat ? chat.name : "", source: "WhatsApp" } });
};

/* ---------- reminders and campaigns, two more tabs of the WhatsApp page ---------- */
const WX = { rem: null, camps: null, loading: {}, form: {} };
function waMoreTabs() { return [["reminders", "Reminders", SVG.note], ["campaigns", "Campaigns", SVG.users]]; }
async function wxLoad(key) {
  if (WX.loading[key]) return;
  WX.loading[key] = true;
  try {
    if (key === "reminders") WX.rem = await waApi("/reminders"); else WX.camps = (await waApi("/campaigns")).campaigns;
    WA.sig = ""; waDraw();
  } catch (e) { toast(e.message, true); }
  WX.loading[key] = false;
}
const wxVal = (id, fallback) => esc(WX.form[id] ?? fallback ?? "");
const wxField = (id, label, fallback, attrs) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" data-wx value="${wxVal(id, fallback)}" ${attrs || ""}></div>`;
function waMorePage(key) {
  const data = key === "reminders" ? WX.rem : WX.camps;
  if (!data) { wxLoad(key); return '<div class="card"><div class="empty">Loading</div></div>'; }
  return key === "reminders" ? wxReminders() : wxCampaigns();
}
function wxReminders() {
  const s = WX.rem.settings;
  const sw = (k, label) => `<button type="button" class="btn small ${s[k] ? "primary" : ""}" data-act="wxswitch" data-v="${k}">${label}: ${s[k] ? "on" : "off"}</button>`;
  const rows = WX.rem.recent.map((r) => `<tr><td><b class="ink">${esc(r.name)}</b></td><td>${r.kind === "24h" ? "A day before" : "30 minutes before"}</td><td class="nowrap">${fmtDT(r.start)}</td><td>${r.error ? `<span class="tag bad">Not sent</span> <small class="muted">${esc(r.error)}</small>` : '<span class="tag good">Sent</span>'}</td></tr>`).join("");
  return `<div class="card"><h3>Appointment reminders</h3><p class="sub">Sent on WhatsApp for appointments in the calendar that are scheduled or confirmed. Meta charges for each message.</p>
    <p class="wa-switches">${sw("on24", "A day before")}${sw("on30", "30 minutes before")}</p>
    <form data-wxform="reminders">${wxField("wx-template24", "Approved template, a day before", s.template24, 'pattern="[a-z0-9_]+" required')}${wxField("wx-template30", "Approved template, 30 minutes before", s.template30, 'pattern="[a-z0-9_]+" required')}
    ${wxField("wx-orgName", "Clinic name in the message", s.orgName, "required")}${wxField("wx-address", "Address in the message", s.address, "required")}${wxField("wx-phone", "Phone in the message", s.phone, "required")}
    <div class="actions"><button class="btn primary">Save</button></div></form></div>
    <div class="card" style="overflow:auto"><h3>Sent lately</h3>${rows ? `<table class="t plain"><thead><tr><th>Person</th><th>Reminder</th><th>Appointment</th><th>Result</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="empty">None yet</div>'}</div>`;
}
ACT.wxswitch = (el) => {
  const k = el.dataset.v, on = !WX.rem.settings[k];
  const save = async () => {
    try { WX.rem.settings = (await waApi("/reminders", { ...WX.rem.settings, [k]: on })).settings; toast(on ? "Turned on" : "Turned off"); WA.sig = ""; waDraw(); } catch (e) { toast(e.message, true); }
  };
  if (!on) return save();
  confirmBox("Turn these reminders on? Clients and leads with appointments will get a WhatsApp message.", save, "Turn on");
};
const WX_GROUPS = [["tocall", "Leads to call"], ["contacted", "Contacted leads"], ["booked", "Booked leads"], ["clients", "Clients"]];
function wxCampaigns() {
  const rows = WX.camps.map((c) => `<tr><td><b class="ink">${esc(c.name)}</b><br><small class="muted">${esc(c.template)}</small></td><td>${c.total}</td><td>${c.sent}</td><td>${c.delivered}</td><td>${c.read}</td><td>${c.failed}</td><td class="nowrap">${fmtDT(c.at)}</td></tr>`).join("");
  return `<div class="card"><h3>New campaign</h3><p class="sub">Sends an approved template. Meta charges for each message. People who asked to stop are left out, nobody gets two campaigns in a week, and one send reaches 200 people at most.</p>
    <form data-wxform="campaign">${wxField("wx-name", "Campaign name", "", 'required maxlength="80"')}${wxField("wx-template", "Approved template name", "", 'required pattern="[a-z0-9_]+"')}${wxField("wx-lang", "Template language code", "en", 'maxlength="5"')}
    <div class="field"><label for="wx-blanks">The template's blanks, one per line, in order. Write {name} for the person's first name.</label><textarea id="wx-blanks" data-wx rows="3">${wxVal("wx-blanks")}</textarea></div>
    ${wxField("wx-image", "Picture link, only if the template has a picture on top", "", 'placeholder="https://"')}
    <p class="wa-switches">${WX_GROUPS.map(([k, l]) => `<label><input type="checkbox" data-wx id="wx-g-${k}" ${WX.form["wx-g-" + k] ? "checked" : ""}> ${l}</label>`).join("")}</p>
    <div class="actions"><button class="btn primary">Check audience and send</button></div></form></div>
    <div class="card" style="overflow:auto">${rows ? `<table class="t plain"><thead><tr><th>Campaign</th><th>People</th><th>Sent</th><th>Delivered</th><th>Read</th><th>Failed</th><th>When</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="empty">No campaigns yet</div>'}</div>`;
}
/* what is typed is kept, because the page is redrawn when others change something */
document.addEventListener("input", (e) => { if (e.target.dataset && "wx" in e.target.dataset) WX.form[e.target.id] = e.target.type === "checkbox" ? e.target.checked : e.target.value; });
document.addEventListener("submit", async (e) => {
  const form = e.target.closest("[data-wxform]"); if (!form) return;
  e.preventDefault();
  const v = (id) => ($("#" + id).value || "").trim();
  try {
    if (form.dataset.wxform === "reminders") {
      const settings = { ...WX.rem.settings, template24: v("wx-template24"), template30: v("wx-template30"), orgName: v("wx-orgName"), address: v("wx-address"), phone: v("wx-phone") };
      WX.rem.settings = (await waApi("/reminders", settings)).settings;
      WX.form = {}; toast("Saved"); WA.sig = ""; waDraw(); return;
    }
    const body = { name: v("wx-name"), template: v("wx-template"), language: v("wx-lang") || "en", blanks: v("wx-blanks").split("\n").map((x) => x.trim()).filter(Boolean), headerImage: v("wx-image"), groups: WX_GROUPS.map(([k]) => k).filter((k) => $("#wx-g-" + k).checked) };
    const { count } = await waApi("/campaigns", { ...body, action: "count" });
    if (!count) return toast("Nobody to send to", true);
    confirmBox(`Send "${body.template}" to ${count} people? Meta charges for each message.`, async () => {
      try { await waApi("/campaigns", { ...body, action: "send" }); toast("Sending"); WX.form = {}; WX.camps = null; WA.sig = ""; waDraw(); } catch (er) { toast(er.message, true); }
    }, "Send");
  } catch (er) { toast(er.message, true); }
});

/* from a client or lead: open their chat, or WhatsApp itself when they have never written */
ACT.openwa = (el) => {
  const ten = phone10(el.dataset.id), chat = waPhones.get(ten);
  if (!chat) return window.open("https://wa.me/91" + ten, "_blank", "noopener");
  WA.phone = chat; WA.tab = "inbox"; WA.filter = "all"; location.hash = "#/whatsapp";
};

/* new ad leads arriving from the sheet */
function alertsAllowed() { return "Notification" in window && Notification.permission === "granted"; }
function newLeadAlert(list) {
  const title = list.length === 1 ? "New lead: " + (clientName(list[0]) || list[0].phone) : list.length + " new leads";
  toast(title);
  if (alertsAllowed()) new Notification(title, { body: list.length === 1 ? list[0].interest || "From an ad" : "Open Leads to see them", tag: "lead" });
}
