"use strict";
/* ================= inbox extras: files, saved messages, campaign and welcome pickers, phone alerts ================= */
const WX_CLINIC = { clinic: "SkinFit Wellness", phone: "+91 91879 67633", address: "3rd Floor, 534/A, 7th Cross Rd, Koramangala 3rd Block, Bengaluru 560034" };

async function wxLoadOptions() {
  if (WX.loading.opts) return;
  WX.loading.opts = true;
  try { const r = await waApi("/templates"); WX.opts = r.options; WX.optsError = r.error; WX.waiting = r.waiting || []; }
  catch (e) { WX.opts = []; WX.optsError = e.message; }
  WX.loading.opts = false; WA.sig = ""; waDraw();
}

/* ---------- choosing an approved message by its words ---------- */
const msgKey = (o) => o.template + "|" + o.language;
const msgChosen = (p) => (WX.opts || []).find((o) => msgKey(o) === WX.form[p + "-tpl"]);
const msgValues = (p, o) => o.fields.map((f, i) => (WX.form[p + "-f" + i] ?? "").trim());
/* the words as they will read, with a sample name where {name} stands for each person's own */
const msgPreview = (p, o) => o.fields.reduce((t, f, i) => t.replaceAll("{" + f + "}", (msgValues(p, o)[i] || "[" + f + "]").replace("{name}", "Priya").replace("{concern}", "acne")), o.text);
function msgDefault(field, ctx) {
  const f = field.toLowerCase().replace(/[^a-z]/g, "");
  if (f === "name" || f === "customername" || f === "customerfirstname") return ctx.name ?? "{name}";
  if (f === "clinic" || f === "orgname") return WX_CLINIC.clinic;
  if (f === "phone" || f === "locationphone") return WX_CLINIC.phone;
  if (f === "address" || f === "orglocationaddress") return WX_CLINIC.address;
  if (f === "date" || f === "bookingdate") return ctx.date || "";
  if (f === "time" || f === "bookingtime") return ctx.time || "";
  if (f === "concern") return ctx.concern || "";
  return "";
}
function msgSelect(p, key, ctx) {
  WX.form[p + "-tpl"] = key;
  const o = msgChosen(p); if (!o) return;
  o.fields.forEach((f, i) => (WX.form[p + "-f" + i] = msgDefault(f, ctx)));
  // a picture uploaded here is served by this system, so its link fills itself in
  WX.form[p + "-img"] = o.media && o.template.startsWith("kaiceo_") ? location.origin + "/api/whatsapp/picture?name=" + o.template + (o.media === "video" ? "&kind=video" : "") : "";
}
function msgPicker(p, ctx) {
  WX.ctx = WX.ctx || {}; WX.ctx[p] = ctx;
  if (!WX.opts) { wxLoadOptions(); return '<div class="sub">Loading messages</div>'; }
  if (WX.optsError) return `<div class="as-warn">${esc(WX.optsError)}</div>`;
  const o = msgChosen(p);
  const options = WX.opts.map((x) => `<option value="${esc(msgKey(x))}" ${o && msgKey(x) === msgKey(o) ? "selected" : ""}>${esc((String(x.category).toUpperCase() === "MARKETING" ? "Offer: " : "") + x.text.replace(/\s+/g, " ").slice(0, 90))}</option>`).join("");
  const fields = o ? o.fields.map((f, i) => `<div class="field"><label for="${p}-f${i}">${esc(f[0].toUpperCase() + f.slice(1))}</label><input id="${p}-f${i}" data-wx data-wxfill="${p}" value="${esc(WX.form[p + "-f" + i] || "")}"></div>`).join("") : "";
  const link = WX.form[p + "-img"] || "";
  const video = o && o.media === "video";
  // every send may carry its own picture or video; an approved message without one on top cannot be given one
  const media = o && o.media ? `<div class="field" style="margin-bottom:8px"><p class="wa-switches"><button type="button" class="btn small" data-act="msgupload" data-p="${p}">${link ? "Change" : "Upload"} the ${video ? "video" : "picture"}</button><input type="file" id="${p}-file" data-wxmedia="${p}" accept="${video ? "video/mp4" : "image/jpeg,image/png"}" hidden><span class="sub">${video ? "MP4, up to 16 MB" : "JPG or PNG, up to 5 MB"}</span></p>${link ? (video ? `<video controls preload="metadata" src="${esc(link)}" style="max-width:260px;border-radius:12px"></video>` : `<img src="${esc(link)}" alt="Picture on the message" style="max-width:260px;border-radius:12px">`) : ""}</div>` : "";
  return `<div class="field"><select data-wxpick="${p}" aria-label="Message"><option value="">Choose a message</option>${options}</select></div>${o ? `${media}${fields}<div class="wa-msg out" id="${p}-preview" style="max-width:520px;margin-bottom:8px">${esc(msgPreview(p, o))}</div>` : ""}`;
}
/* everything needed to send, or null after saying what is missing */
function msgRead(p) {
  const o = msgChosen(p);
  if (!o) { toast("Choose a message", true); return null; }
  const values = msgValues(p, o), image = (WX.form[p + "-img"] || "").trim();
  if (values.some((v) => !v)) { toast("Fill in every blank of the message", true); return null; }
  if (o.media && !image) { toast(`Upload the ${o.media === "video" ? "video" : "picture"} for this message`, true); return null; }
  return { template: o.template, language: o.language, values, image: o.media ? image : "", text: o.text };
}
document.addEventListener("change", (e) => {
  const p = e.target.dataset && e.target.dataset.wxpick; if (!p) return;
  msgSelect(p, e.target.value, WX.ctx[p] || {}); WA.sig = ""; waDraw();
});
document.addEventListener("input", (e) => {
  const p = e.target.dataset && e.target.dataset.wxfill; if (!p) return;
  WX.form[e.target.id] = e.target.value;
  const o = msgChosen(p), box = document.getElementById(p + "-preview"); if (o && box) box.textContent = msgPreview(p, o);
});

ACT.msgupload = (el) => $("#" + el.dataset.p + "-file").click();
document.addEventListener("change", async (e) => {
  const p = e.target.dataset && e.target.dataset.wxmedia; if (!p || !e.target.files[0]) return;
  const form = new FormData(); form.append("file", e.target.files[0]);
  toast("Uploading");
  try {
    const res = await fetch(WA_API + "/templates/media", { method: "POST", credentials: "same-origin", body: form });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.message || "Upload failed (" + res.status + ")");
    WX.form[p + "-img"] = location.origin + j.path; WA.sig = ""; waDraw();
  } catch (er) { toast(er.message, true); }
});

/* ---------- the bottom of a chat: typing, attaching, saved messages ---------- */
function waComposer(chat, late) {
  if (WA.pick === chat.phone) {
    const ten = chat.phone.slice(-10);
    const client = DB.clients.find((x) => phone10(x.phone) === ten), lead = client ? null : DB.leads.find((x) => phone10(x.phone) === ten);
    const now = new Date().toISOString();
    const next = DB.appointments.filter((a) => a.status !== "cancelled" && a.start > now && (client ? a.clientId === client.id : lead && a.leadId === lead.id)).sort((a, b) => a.start.localeCompare(b.start))[0];
    const who = (client && client.firstName) || (lead && lead.firstName) || String(chat.name || "").split(" ")[0] || "there";
    return `<div>${msgPicker("chat", { name: who, date: next ? fmtDate(next.start) : "", time: next ? fmtTime(next.start) : "", concern: (lead && lead.interest) || "" })}<div class="actions"><button type="button" class="btn" data-act="wapickclose">Cancel</button><button type="button" class="btn primary" data-act="wapicksend">Send this message</button></div></div>`;
  }
  const saved = '<button type="button" class="btn small" data-act="wapick">Send a saved message</button>';
  if (late) return `<div class="sub">More than 24 hours since their last message. WhatsApp only allows an approved message now.</div><p class="wa-switches">${saved}</p>`;
  return `<form class="wa-send" data-waform="send"><input id="wa-text" autocomplete="off" placeholder="Type a reply, or a note for the file you attach" value="${esc(WA.draft[chat.phone] || "")}"><button class="btn primary">Send</button></form>
    <p class="wa-switches" style="margin-top:8px"><button type="button" class="btn small" data-act="waattach">Attach photo or file</button><input type="file" id="wa-attach" accept="image/jpeg,image/png,video/mp4,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt" hidden>${saved}</p>`;
}
ACT.wapick = () => { WA.pick = WA.phone; for (const k of Object.keys(WX.form)) if (k.startsWith("chat-")) delete WX.form[k]; WA.sig = ""; waDraw(); };
ACT.wapickclose = () => { WA.pick = ""; WA.sig = ""; waDraw(); };
ACT.wapicksend = async () => {
  const m = msgRead("chat"); if (!m || WA.busy) return;
  WA.busy = true;
  if (await waDo({ action: "template", phone: WA.phone, ...m }, "Sent")) WA.pick = "";
  WA.busy = false; WA.sig = ""; waDraw();
};
ACT.waattach = () => $("#wa-attach").click();
document.addEventListener("change", async (e) => {
  if (e.target.id !== "wa-attach" || !e.target.files[0]) return;
  const file = e.target.files[0], phone = WA.phone, caption = (WA.draft[phone] || "").trim();
  confirmBox(`Send "${file.name}" to this chat?`, async () => {
    const form = new FormData(); form.append("file", file); form.append("phone", phone); form.append("caption", caption);
    toast("Sending file");
    try {
      const res = await fetch(WA_API + "/chats/file", { method: "POST", credentials: "same-origin", body: form });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.message || "Could not send (" + res.status + ")"); }
      delete WA.draft[phone]; toast("Sent"); WA.sig = ""; await waLoad();
    } catch (er) { toast(er.message, true); }
  }, "Send");
  e.target.value = "";
});

/* ---------- campaigns ---------- */
const WX_GROUPS = [["tocall", "Leads to call"], ["contacted", "Contacted leads"], ["booked", "Booked leads"], ["clients", "Clients"]];
const wxBold = (t) => esc(t).replace(/\*([^*\n]+)\*/g, "<b>$1</b>");
function wxCampaignCard(c) {
  const media = !c.picture ? "" : c.video ? `<video controls preload="none" src="${esc(c.picture)}" style="width:100%;border-radius:12px"></video>` : `<img loading="lazy" src="${esc(c.picture)}" alt="Campaign picture" style="width:100%;border-radius:12px">`;
  const stats = [["People", c.total], c.old ? null : ["Sent", c.sent], ["Delivered", c.delivered], ["Read", c.read], c.old || !c.failed ? null : ["Failed", c.failed], c.old ? ["Cost", inr0(c.cost)] : null, c.old ? ["Leads", c.leads] : null].filter(Boolean);
  return `<div class="card">${media}<p style="margin:8px 0 2px"><b class="ink">${esc(c.name)}</b></p><p class="sub">${fmtDT(c.at)}${c.old ? ' <span class="tag info">Grexa</span>' : ""}</p>
    <div style="white-space:pre-wrap;max-height:180px;overflow:auto;margin:8px 0">${wxBold(c.body || c.template)}</div>
    <p class="wa-switches">${stats.map(([k, v]) => `<span class="tag">${k}: ${esc(v)}</span>`).join("")}</p></div>`;
}
function wxCampaigns() {
  const cards = WX.camps.map(wxCampaignCard).join("");
  const bring = WX.camps.some((c) => c.old) ? "" : `<div class="card"><h3>Past campaigns from Grexa</h3><p class="sub">Choose the Grexa file saved on 25 December (grexa-export-25dec.json). Only the campaigns are read: their messages, pictures and results.</p><p class="wa-switches"><button type="button" class="btn small" data-act="campimport">Add past campaigns</button><input type="file" id="camp-file" accept="application/json,.json" hidden><span class="sub">${esc(WX.importing || "")}</span></p></div>`;
  return `<div class="card"><h3>New campaign</h3><p class="sub">Sends an approved message. Meta charges for each one. People who asked to stop are left out, nobody gets two campaigns in a week, and one send reaches 200 people at most. Write {name} in a blank for each person's first name.</p>
    <form data-wxform="campaign">${msgPicker("camp", {})}
    <p class="wa-switches">${WX_GROUPS.map(([k, l]) => `<label><input type="checkbox" data-wx id="wx-g-${k}" ${WX.form["wx-g-" + k] ? "checked" : ""}> ${l}</label>`).join("")}</p>
    <div class="actions"><button class="btn primary">Check audience and send</button></div></form></div>
    ${bring}<h3 style="margin:18px 0 8px">Previous campaigns</h3>${cards ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px;align-items:start">${cards}</div>` : '<div class="card"><div class="empty">No campaigns yet</div></div>'}`;
}
async function wxSendCampaign() {
  const m = msgRead("camp"); if (!m) return;
  const body = { template: m.template, language: m.language, blanks: m.values, headerImage: m.image, groups: WX_GROUPS.map(([k]) => k).filter((k) => $("#wx-g-" + k).checked) };
  const { count } = await waApi("/campaigns", { ...body, action: "count" });
  if (!count) return toast("Nobody to send to", true);
  confirmBox(`Send this message to ${count} people? Meta charges for each one.`, async () => {
    try { await waApi("/campaigns", { ...body, action: "send" }); toast("Sending"); WX.form = {}; WX.camps = null; WA.sig = ""; waDraw(); } catch (er) { toast(er.message, true); }
  }, "Send");
}

/* ---------- bringing Grexa's campaigns across ---------- */
ACT.campimport = () => $("#camp-file").click();
document.addEventListener("change", async (e) => {
  if (e.target.id !== "camp-file" || !e.target.files[0]) return;
  const say = (t) => { WX.importing = t; WA.sig = ""; waDraw(); };
  try {
    const data = JSON.parse(await e.target.files[0].text());
    const found = (data.lists || {})["promotional-campaigns"];
    const list = Array.isArray(found) ? found : (found && found.data) || [];
    if (!list.length) throw new Error("No campaigns in this file. Choose grexa-export-25dec.json.");
    // only what is shown on this page: no customer lists leave the computer
    const campaigns = list.map((c) => ({ oldId: c._id, name: c.name, text: ((c.messages || [])[0] || {}).sampleMsg?.text || c.desc || "", picture: c.img || "", sentAt: c.executedAt || c.cOn, total: c.targetReach || c.estCustomers || 0, delivered: c.delivered || 0, read: c.read || 0, cost: c.cost || 0, leads: c.leads || 0 }));
    let added = 0, noPicture = 0;
    for (let i = 0; i < campaigns.length; i += 5) {
      say(`Adding ${Math.min(i + 5, campaigns.length)} of ${campaigns.length}`);
      const r = await waApi("/campaigns/import", { campaigns: campaigns.slice(i, i + 5) });
      added += r.added; noPicture += r.noPicture;
    }
    toast(`${added} campaigns added${noPicture ? ", " + noPicture + " without their picture" : ""}`);
    WX.importing = ""; WX.camps = null; WA.sig = ""; waDraw();
  } catch (er) { say(""); toast(er.message, true); }
});

/* ---------- writing a new message for Meta to approve ---------- */
function wxNewMessage() {
  const offer = WX.form["wx-newkind"] === "offer";
  const waiting = (WX.waiting || []).map((o) => `<p class="sub"><span class="tag ${o.status.toUpperCase() === "REJECTED" ? "bad" : "warn"}">${o.status.toUpperCase() === "REJECTED" ? "Refused" : "Waiting for approval"}</span> ${esc(o.text.replace(/\s+/g, " ").slice(0, 100))}</p>`).join("");
  return `<div class="card"><h3>Write a new message</h3><p class="sub">WhatsApp has to approve it before it can be chosen. Use {name}, {date}, {time}, {address}, {phone} or {clinic} where those should appear.</p>
    <form data-wxform="newmessage"><p class="wa-switches"><label for="wx-newkind">Kind</label><select id="wx-newkind" data-wx data-wxkind><option value="service" ${offer ? "" : "selected"}>Appointment message</option><option value="offer" ${offer ? "selected" : ""}>Offer</option></select></p>
    <div class="field"><textarea id="wx-new" data-wx rows="5" aria-label="New message" placeholder="${offer ? "Hi {name}, this month we have a special price on hydra facials at {clinic}. Reply to book your visit." : "Hi {name}, we look forward to seeing you on {date} at {time}. Call {phone} if you need help."}">${wxVal("wx-new")}</textarea></div>
    ${offer ? '<p class="wa-switches"><label for="wx-newpic">Picture or video on top (optional: JPG or PNG up to 5 MB, MP4 up to 16 MB)</label><input type="file" id="wx-newpic" accept="image/jpeg,image/png,video/mp4"></p><p class="sub">Offers cost more than appointment messages, and a line saying how to stop them is added at the end.</p>' : ""}
    <div class="actions"><button class="btn primary">Send for approval</button></div></form>${waiting}</div>`;
}
async function wxSubmitNew() {
  const offer = WX.form["wx-newkind"] === "offer", text = ($("#wx-new").value || "").trim();
  const picture = offer && $("#wx-newpic") && $("#wx-newpic").files[0];
  const body = new FormData(); body.append("text", text); body.append("kind", offer ? "offer" : "service"); if (picture) body.append("picture", picture);
  const res = await fetch(WA_API + "/templates", { method: "POST", credentials: "same-origin", body });
  if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.message || "Could not send it (" + res.status + ")"); }
  delete WX.form["wx-new"]; toast("Sent to WhatsApp for approval"); WX.opts = null; WX.rem = null; WA.sig = ""; waDraw();
}
document.addEventListener("change", (e) => { if (e.target.dataset && "wxkind" in e.target.dataset) { WX.form["wx-newkind"] = e.target.value; WA.sig = ""; waDraw(); } });

/* ---------- welcome message for new leads ---------- */
async function wxLoadWelcome() {
  if (WX.loading.wel) return;
  WX.loading.wel = true;
  try {
    const w = (await waApi("/welcome")).welcome; WX.welcome = w;
    if (w.template) { WX.form["wel-tpl"] = w.template + "|" + w.language; w.values.forEach((v, i) => (WX.form["wel-f" + i] = v)); WX.form["wel-img"] = w.image; }
  } catch (e) { toast(e.message, true); }
  WX.loading.wel = false; WA.sig = ""; waDraw();
}
function wxWelcome() {
  if (!WX.welcome) { wxLoadWelcome(); return ""; }
  const on = WX.welcome.on;
  return `<div class="card"><h3><span class="grow">Welcome message for new leads</span><span class="tag ${on ? "good" : ""}">${on ? "On" : "Off"}</span></h3>
    <p class="sub">Sent to a new lead from the ad sheet or the website form, not to old ones. Write {name} or {concern} in a blank.</p>
    ${msgPicker("wel", { concern: "{concern}" })}<div class="actions">${on ? '<button type="button" class="btn" data-act="welcomeoff">Turn off</button>' : ""}<button type="button" class="btn primary" data-act="welcomeon">${on ? "Save" : "Turn on"}</button></div></div>`;
}
async function wxSaveWelcome(body, done) {
  try { WX.welcome = (await waApi("/welcome", body)).welcome; toast(done); } catch (e) { toast(e.message, true); }
  WA.sig = ""; waDraw();
}
ACT.welcomeon = () => {
  const m = msgRead("wel"); if (!m) return;
  confirmBox("Send this to every new lead by itself?", () => wxSaveWelcome({ on: true, ...m }, "Saved and on"), "Turn on");
};
ACT.welcomeoff = () => wxSaveWelcome({ ...WX.welcome, on: false }, "Turned off");

/* ---------- alerts on this phone or computer, also when Kaiceo is closed ---------- */
const b64Bytes = (s) => Uint8Array.from(atob((s + "=".repeat((4 - (s.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function waPush() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !alertsAllowed()) return false;
  const reg = await navigator.serviceWorker.register("/kaiceo-sw.js");
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64Bytes((await waApi("/push")).key) }));
  await waApi("/push", { subscription: sub.toJSON() });
  window.waPushOn = true;
  return true;
}
ACT.waalerts = async () => {
  try {
    await Notification.requestPermission();
    if (await waPush()) toast("Alerts are on for this device");
    else if (alertsAllowed()) toast("This browser can alert only while the page is open");
  } catch (e) { toast("Could not turn on alerts on this device", true); }
  render();
};
setTimeout(() => waPush().catch(() => {}), 4000);
