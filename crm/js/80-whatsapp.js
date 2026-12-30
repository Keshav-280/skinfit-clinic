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
function waMoreTabs() { return [["reminders", "Messages", SVG.note], ["campaigns", "Campaigns", SVG.users]]; }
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
const WX_EVENTS = [["added", "Booking confirmed"], ["moved", "Time changed"], ["cancelled", "Cancelled"], ["noshow", "Missed visit"]];
const wxKind = (k) => {
  const e = WX_EVENTS.find((x) => x[0] === k.split(":")[0]); if (e) return e[1];
  const m = +k.slice(1); return (m % 1440 === 0 && m > 1440 ? m / 1440 + " days" : m % 60 === 0 ? m / 60 + " hours" : m + " minutes") + " before";
};
/* the wording with an example filled in, the way the person would read it */
const wxFill = (text) => {
  const s = WX.rem.settings, ex = { name: "Priya", clinic: s.orgName, date: "Wed, 6 Jan", time: "5:00 PM", address: s.address, phone: s.phone };
  return String(text || "").replace(/\{(\w+)\}/g, (w, k) => ex[k] ?? w);
};
/* a list of wordings (never template names) and the chosen one in full */
function wxPicker(key, m) {
  const list = WX.rem.choices.filter((c) => c.status === "APPROVED");
  const seen = new Set(), options = [];
  for (const c of list.some((c) => c.template === m.template) ? list : [{ ...m }, ...list]) {
    if (seen.has(c.text) && c.template !== m.template) continue;
    seen.add(c.text);
    options.push(`<option value="${esc(c.template)}" ${c.template === m.template ? "selected" : ""}>${esc(wxFill(c.text).replace(/\s+/g, " ").slice(0, 90))}</option>`);
  }
  return `<div class="field"><select data-wxmsg="${esc(key)}" aria-label="Message">${options.join("")}</select></div><div class="wa-msg out" style="max-width:520px;align-self:flex-start;margin-bottom:6px">${esc(wxFill(m.text))}</div>`;
}
const wxOnOff = (key, on) => `<button type="button" class="btn small ${on ? "primary" : ""}" data-act="wxswitch" data-v="${esc(key)}">${on ? "On" : "Off"}</button>`;
function wxReminders() {
  const s = WX.rem.settings;
  const staff = staffList().map((p) => `<option value="${esc(p.id)}" ${p.id === s.botStaffId ? "selected" : ""}>${esc(p.name)}</option>`).join("");
  const reminders = s.reminders.map((r) => `<div style="border-top:1px solid var(--linen);padding:12px 0">
    <p class="wa-switches"><input type="number" min="1" max="336" value="${r.amount}" data-wxamount="${esc(r.id)}" aria-label="How long before" style="width:80px">
    <select data-wxunit="${esc(r.id)}" aria-label="Minutes, hours or days">${["minutes", "hours", "days"].map((u) => `<option ${u === r.unit ? "selected" : ""}>${u}</option>`).join("")}</select><span>before the appointment</span>
    ${wxOnOff("r:" + r.id, r.on)}<button type="button" class="btn small ghost" data-act="wxremove" data-v="${esc(r.id)}">Remove</button></p>${wxPicker("r:" + r.id, r)}</div>`).join("");
  const events = WX_EVENTS.map(([k, label]) => `<div style="border-top:1px solid var(--linen);padding:12px 0"><p class="wa-switches"><b class="ink">${label}</b>${wxOnOff("e:" + k, s.events[k].on)}</p>${wxPicker("e:" + k, s.events[k])}</div>`).join("");
  const waiting = WX.rem.choices.filter((c) => c.status !== "APPROVED" && c.template.startsWith("kaiceo_")).map((c) => `<p class="sub"><span class="tag ${c.status === "REJECTED" ? "bad" : "warn"}">${c.status === "REJECTED" ? "Refused" : "Waiting for approval"}</span> ${esc(wxFill(c.text).replace(/\s+/g, " ").slice(0, 100))}</p>`).join("");
  const rows = WX.rem.recent.map((r) => `<tr><td><b class="ink">${esc(r.name)}</b></td><td>${esc(wxKind(r.kind))}</td><td class="nowrap">${fmtDT(r.start)}</td><td>${r.error ? `<span class="tag bad">Not sent</span> <small class="muted">${esc(r.error)}</small>` : '<span class="tag good">Sent</span>'}</td></tr>`).join("");
  return `${WX.rem.choicesError ? `<div class="as-warn">${esc(WX.rem.choicesError)}</div>` : ""}
    <div class="card"><h3><span class="grow">Reminders</span><button type="button" class="btn small" data-act="wxadd">+ Add reminder</button></h3><p class="sub">Sent on WhatsApp before appointments that are scheduled or confirmed.</p>${reminders || '<div class="empty">No reminders</div>'}</div>
    <div class="card"><h3>Booking messages</h3><p class="sub">Sent when staff save the change.</p>${events}</div>
    <div class="card"><h3>Write a new message</h3><p class="sub">WhatsApp has to approve it before it can be chosen above. Use {name}, {date}, {time}, {address}, {phone} or {clinic} where those should appear.</p>
    <form data-wxform="newmessage"><div class="field"><textarea id="wx-new" data-wx rows="5" aria-label="New message" placeholder="Hi {name}, we look forward to seeing you on {date} at {time}. Call {phone} if you need help.">${wxVal("wx-new")}</textarea></div><div class="actions"><button class="btn primary">Send for approval</button></div></form>${waiting}</div>
    <div class="card"><h3>Booking by the bot</h3><p class="sub">When on, the bot puts a visit in the calendar after the person says yes to a date, time and clinic. It books only free times inside working hours, in this person's column. Check these bookings.</p>
    <p class="wa-switches">${wxOnOff("bot", s.botBooking)}<label for="wx-staff">Books into</label><select id="wx-staff" data-wxstaff><option value="">Choose a person</option>${staff}</select></p>
    <form data-wxform="reminders">${wxField("wx-address", "Koramangala address in messages", s.address, "required")}<div class="actions"><button class="btn">Save address</button></div></form></div>
    <div class="card" style="overflow:auto"><h3>Sent lately</h3>${rows ? `<table class="t plain"><thead><tr><th>Person</th><th>Message</th><th>Appointment</th><th>Result</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="empty">None yet</div>'}</div>`;
}
async function wxSave(patch, done) {
  try { WX.rem.settings = (await waApi("/reminders", { ...WX.rem.settings, ...patch })).settings; toast(done); } catch (e) { toast(e.message, true); }
  WA.sig = ""; waDraw();
}
/* "r:<id>" is a reminder, "e:<kind>" a booking message: change one of them and save */
function wxChange(key, change, done) {
  const s = WX.rem.settings, [type, id] = key.split(":");
  if (type === "r") return wxSave({ reminders: s.reminders.map((r) => (r.id === id ? { ...r, ...change } : r)) }, done);
  return wxSave({ events: { ...s.events, [id]: { ...s.events[id], ...change } } }, done);
}
ACT.wxswitch = (el) => {
  const key = el.dataset.v, s = WX.rem.settings, [type, id] = key.split(":");
  const on = !(key === "bot" ? s.botBooking : type === "r" ? s.reminders.find((r) => r.id === id).on : s.events[id].on);
  const apply = () => (key === "bot" ? wxSave({ botBooking: on }, on ? "Turned on" : "Turned off") : wxChange(key, { on }, on ? "Turned on" : "Turned off"));
  if (!on) return apply();
  if (key === "bot" && !s.botStaffId) return toast("Choose who the bot books into first", true);
  confirmBox(key === "bot" ? "Let the bot book visits into the calendar by itself?" : "Turn this message on? Clients and leads will get it on WhatsApp.", apply, "Turn on");
};
ACT.wxadd = () => {
  const s = WX.rem.settings;
  if (s.reminders.length >= 6) return toast("Six reminders at most", true);
  const hours = [2, 1, 3, 4, 6, 12, 48, 72].find((h) => !s.reminders.some((r) => (r.unit === "hours" && r.amount === h) || (r.unit === "days" && r.amount * 24 === h)));
  const like = s.events.added;
  const base = s.reminders[0] || { template: "", language: like.language, blanks: like.blanks, text: "" };
  wxSave({ reminders: [...s.reminders, { id: uid("r"), on: false, amount: hours, unit: "hours", template: base.template, language: base.language, blanks: base.blanks, text: base.text }] }, "Reminder added. Choose its time and message, then turn it on");
};
ACT.wxremove = (el) => confirmBox("Remove this reminder?", () => wxSave({ reminders: WX.rem.settings.reminders.filter((r) => r.id !== el.dataset.v) }, "Removed"), "Remove");
document.addEventListener("change", (e) => {
  const d = e.target.dataset; if (!d || !WX.rem) return;
  if ("wxstaff" in d) return wxSave({ botStaffId: e.target.value, ...(e.target.value ? {} : { botBooking: false }) }, "Saved");
  if (d.wxmsg) {
    const c = WX.rem.choices.find((x) => x.template === e.target.value);
    if (c) wxChange(d.wxmsg, { template: c.template, language: c.language, blanks: c.blanks, text: c.text }, "Saved");
    return;
  }
  const id = d.wxamount || d.wxunit; if (!id) return;
  const r = WX.rem.settings.reminders.find((x) => x.id === id);
  const amount = d.wxamount ? Math.floor(+e.target.value) : r.amount, unit = d.wxunit ? e.target.value : r.unit;
  const minutes = amount * (unit === "days" ? 1440 : unit === "hours" ? 60 : 1);
  const taken = WX.rem.settings.reminders.some((x) => x.id !== id && x.amount * (x.unit === "days" ? 1440 : x.unit === "hours" ? 60 : 1) === minutes);
  if (!(minutes >= 10 && minutes <= 20160) || taken) { toast(taken ? "There is already a reminder at that time" : "Choose between 10 minutes and 14 days", true); WA.sig = ""; return waDraw(); }
  wxChange("r:" + id, { amount, unit }, "Saved");
});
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
      delete WX.form["wx-address"];
      return wxSave({ address: v("wx-address") }, "Saved");
    }
    if (form.dataset.wxform === "newmessage") {
      await waApi("/reminders", { newMessage: v("wx-new") });
      delete WX.form["wx-new"]; toast("Sent to WhatsApp for approval"); WX.rem = null; WA.sig = ""; return waDraw();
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
