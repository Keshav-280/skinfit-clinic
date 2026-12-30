"use strict";
/* ================= WhatsApp: inbox, and the bot's information with a practice chat =================
   Chats live on the server and are fetched while this page is open. The page draws itself into #wa,
   so the CRM's own refreshes do not wipe what someone is typing. */
const WA = { tab: "inbox", phone: "", list: null, open: null, turns: [], busy: false, draft: {}, sig: "", filter: "all", find: "" };
const WA_WHO = { customer: "", bot: "Bot", staff: "Kaiceo", phone: "Phone" };
const WA_API = "/api/whatsapp";
async function waApi(path, body) {
  const res = await fetch(WA_API + path, { method: body ? "POST" : "GET", credentials: "same-origin", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 401) throw new AuthError("Your session ended. Reload the page and log in again.");
  if (!res.ok) { let m = ""; try { const j = await res.json(); m = j.message || j.error; } catch (e) {} throw new Error(m || "Server error " + res.status); }
  return res.json();
}

function pageChats() {
  setTimeout(waLoad, 0);
  WA.sig = "";
  const alerts = "Notification" in window && Notification.permission === "default" ? '<button class="btn small" data-act="waalerts">Turn on alerts</button>' : "";
  return `<div class="pagehead"><h1>WhatsApp</h1><span class="grow"></span>${alerts}${seg("watab", [["inbox", "Chats", SVG.users], ["bot", "Bot", SVG.note], ...(typeof waMoreTabs === "function" ? waMoreTabs() : [])], WA.tab, "watab")}</div><div id="wa"><div class="card"><div class="empty">Loading</div></div></div>`;
}
ACT.waalerts = async () => { await Notification.requestPermission(); render(); };
/* new messages are noticed on every page: a count on the menu, and a desktop alert if allowed */
let waSeen = null;
async function waWatch() {
  try {
    const { chats } = await waApi("/chats");
    WA.unread = chats.filter((c) => c.unread).length;
    waSeenHook(chats);
    const latest = chats.reduce((m, c) => (c.lastInAt > m ? c.lastInAt : m), "");
    if (waSeen !== null && latest > waSeen && !window.waPushOn && "Notification" in window && Notification.permission === "granted") {
      const c = chats.find((x) => x.lastInAt === latest); new Notification("WhatsApp: " + waName(c), { body: c.lastText, tag: "wa" });
    }
    waSeen = latest;
  } catch (e) {}
}
setInterval(waWatch, 15000); setTimeout(waWatch, 3000);
ACT.watab = (el) => { WA.tab = el.dataset.v; render(); };

async function waLoad() {
  if (!document.getElementById("wa")) return;
  try {
    const list = await waApi("/chats");
    const open = WA.tab === "inbox" && WA.phone ? await waApi("/chats?phone=" + encodeURIComponent(WA.phone)) : null;
    WA.list = list; WA.open = open; waDraw();
  } catch (e) {
    const box = document.getElementById("wa"); if (box && !WA.list) box.innerHTML = `<div class="card"><div class="empty">${esc(e.message)}</div></div>`;
  }
}
setInterval(() => { if (WA.tab === "inbox" && !document.hidden) waLoad(); }, 5000);

const waName = (c) => { const p = [...DB.clients, ...DB.leads].find((x) => phone10(x.phone) === c.phone.slice(-10)); return (p && clientName(p)) || c.name || c.phone; };
function waMedia(m) {
  if (!m || !m.mediaId) return "";
  const src = WA_API + "/chats/media?id=" + encodeURIComponent(m.mediaId), t = m.mediaType || "";
  if (/^image\/(jpeg|png|webp)/.test(t)) return `<a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="Photo from the chat"></a>`;
  if (t.startsWith("audio/")) return `<audio controls preload="none" src="${src}"></audio>`;
  if (t.startsWith("video/")) return `<video controls preload="none" src="${src}"></video>`;
  return `<a href="${src}" target="_blank" rel="noopener">Open file</a>`;
}
const waBubble = (dir, who, text, at, m) => `<div class="wa-msg ${dir}">${waMedia(m)}<div>${esc(text)}</div><small>${[who, at ? fmtDT(at) : ""].filter(Boolean).map(esc).join(", ")}</small></div>`;

function waDraw() {
  const box = document.getElementById("wa"); if (!box || !WA.list) return;
  const sig = JSON.stringify([WA.tab, WA.list, WA.open, WA.turns, WA.busy]);
  if (sig === WA.sig && box.dataset.drawn) return;
  WA.sig = sig; box.dataset.drawn = "1";
  const typing = document.activeElement && document.activeElement.id && box.contains(document.activeElement) ? document.activeElement.id : "";
  const note = WA.list.connected ? "" : '<div class="as-warn">No WhatsApp number is connected yet. Messages will appear here once it is. The practice chat under Bot works now.</div>';
  box.innerHTML = note + (WA.tab === "bot" ? waBotHtml() : WA.tab === "inbox" ? waInboxHtml() : waMorePage(WA.tab));
  const th = box.querySelector(".wa-thread"); if (th) th.scrollTop = th.scrollHeight;
  if (typing) { const el = document.getElementById(typing); if (el) { el.focus(); el.setSelectionRange && el.setSelectionRange(el.value.length, el.value.length); } }
}

function waInboxHtml() {
  const o = WA.open && WA.open.chat, all = WA.list.chats, q = WA.find.toLowerCase();
  const tests = { all: () => true, unread: (c) => c.unread, needs: (c) => c.needsStaff, paused: (c) => !c.botOn };
  const chips = [["all", "All"], ["unread", "Unread"], ["needs", "Needs you"], ["paused", "Bot paused"]]
    .map(([k, label]) => `<button type="button" class="btn small ${WA.filter === k ? "primary" : ""}" data-act="wafilter" data-v="${k}">${label} ${all.filter(tests[k]).length}</button>`).join("");
  const chats = all.filter(tests[WA.filter]).filter((c) => !q || (waName(c) + " " + c.phone).toLowerCase().includes(q)).slice(0, 200);
  const rows = chats.map((c) => `<button type="button" class="wa-row ${c.phone === WA.phone ? "on" : ""}" data-act="waopen" data-id="${esc(c.phone)}"><b>${esc(waName(c))}</b>${c.needsStaff ? '<span class="tag bad">needs you</span>' : ""}${c.unread ? `<span class="tag info">${c.unread}</span>` : ""}<small>${esc(c.lastText)}</small></button>`).join("");
  let right = '<div class="empty">Choose a chat</div>';
  if (o) {
    const late = !o.lastInAt || Date.now() - new Date(o.lastInAt).getTime() > 86400000;
    right = `<div class="wa-head"><span><b class="ink">${esc(waName(o))}</b><br><small class="muted">${esc(o.phone)}</small></span><button class="btn small" data-act="wachatbot">${o.botOn ? "Stop bot in this chat" : "Let bot reply in this chat"}</button></div>${typeof waContext === "function" ? waContext(o) : ""}
      <div class="wa-thread">${WA.open.messages.map((m) => waBubble(m.dir, m.by || WA_WHO[m.sender] || "", m.text, m.at, m)).join("")}</div>
      ${typeof waComposer === "function" ? waComposer(o, late) : late ? '<div class="sub">More than 24 hours since their last message. WhatsApp only allows an approved template now.</div>'
        : `<form class="wa-send" data-waform="send"><input id="wa-text" autocomplete="off" placeholder="Type a reply" value="${esc(WA.draft[o.phone] || "")}"><button class="btn primary">Send</button></form>`}`;
  }
  return `<div class="wa-chips">${chips}<input id="wa-find" placeholder="Search name or number" value="${esc(WA.find)}"></div><div class="wa-grid"><div class="card wa-list">${rows || '<div class="empty">No chats here</div>'}</div><div class="card">${right}</div></div>`;
}

function waBotHtml() {
  const s = WA.list.settings;
  return `<div class="cols2"><div class="card"><h3><span class="grow">What the bot knows</span><button class="btn small ${s.enabled ? "" : "primary"}" data-act="waenable">${s.enabled ? "Turn bot off" : "Turn bot on"}</button></h3>
    <p class="sub">The bot is <b class="ink">${s.enabled ? "ON: it replies to people who message the clinic" : "OFF"}</b>. Prices, both addresses, common questions and the way it talks are already built in. Write here only what is new or different, such as an offer or a holiday; it wins over the built-in information.</p>
    <p class="wa-switches"><button type="button" class="btn small" data-act="waswitch" data-v="followups">Follow-ups: ${s.followups ? "on" : "off"}</button><button type="button" class="btn small" data-act="waswitch" data-v="photos">Look at photos: ${s.photos ? "on" : "off"}</button><button type="button" class="btn small" data-act="wabrochure">${s.brochure ? "Replace brochure" : "Upload brochure"}</button><input type="file" id="wa-brochure" accept="application/pdf" hidden>${s.brochure ? `<a href="/api/whatsapp/brochure" target="_blank" rel="noopener">${esc(s.brochure)}</a>` : ""}</p>
    <form data-waform="knowledge"><div class="field"><textarea id="wa-know" rows="18">${esc(WA.draft.knowledge ?? s.knowledge)}</textarea></div><div class="actions"><button type="button" class="btn" data-act="wafile">Add from a text file</button><input type="file" id="wa-file" accept=".txt,.md,.csv,text/plain" hidden><button class="btn primary">Save</button></div></form></div>
    <div class="card"><h3><span class="grow">Practice chat</span><button class="btn small ghost" data-act="waclear">Start again</button></h3><p class="sub">Nothing here is sent to anyone.</p>
    <div class="wa-thread">${WA.turns.map((t) => waBubble(t.dir, t.who || "", t.text)).join("")}${WA.busy ? '<div class="sub">Writing</div>' : ""}</div>
    <form class="wa-send" data-waform="test"><input id="wa-try" autocomplete="off" placeholder="Write as a patient would" value="${esc(WA.draft.try || "")}"><button class="btn primary" ${WA.busy ? "disabled" : ""}>Send</button></form></div></div>`;
}

async function waDo(body, done) {
  try { const r = await waApi("/chats", body); if (done) toast(done); await waLoad(); return r; }
  catch (e) { toast(e.message, true); return null; }
}
ACT.waopen = (el) => { WA.phone = el.dataset.id; waLoad(); };
ACT.wachatbot = () => waDo({ action: "chatBot", phone: WA.phone, on: !WA.open.chat.botOn });
ACT.waenable = () => {
  const on = !WA.list.settings.enabled;
  if (!on) return waDo({ action: "botEnabled", on }, "Bot turned off");
  confirmBox("Turn the bot on? It will reply by itself to people who message the clinic.", () => waDo({ action: "botEnabled", on }, "Bot turned on"), "Turn on");
};
ACT.waclear = () => { WA.turns = []; waDraw(); };
ACT.wafilter = (el) => { WA.filter = el.dataset.v; WA.sig = ""; waDraw(); };
ACT.waswitch = (el) => {
  const key = el.dataset.v, on = !WA.list.settings[key];
  const what = key === "followups" ? "The bot will nudge quiet chats after 30 minutes and after 22 hours." : "Photos people send will be shown to the AI (OpenAI) so the bot can respond. It will not diagnose.";
  if (!on) return waDo({ action: key, on }, "Turned off");
  confirmBox(what + " Turn on?", () => waDo({ action: key, on }, "Turned on"), "Turn on");
};
ACT.wabrochure = () => $("#wa-brochure").click();
document.addEventListener("change", async (e) => {
  if (e.target.id !== "wa-brochure" || !e.target.files[0]) return;
  const form = new FormData(); form.append("file", e.target.files[0]);
  toast("Uploading");
  try {
    const res = await fetch(WA_API + "/brochure", { method: "POST", credentials: "same-origin", body: form });
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.message || "Upload failed (" + res.status + ")"); }
    toast("Brochure saved"); await waLoad();
  } catch (er) { toast(er.message, true); }
});
ACT.wafile = () => $("#wa-file").click();
document.addEventListener("change", async (e) => {
  if (e.target.id !== "wa-file" || !e.target.files[0]) return;
  const added = await e.target.files[0].text();
  const area = $("#wa-know"); area.value = [area.value.trim(), added.trim()].filter(Boolean).join("\n\n"); WA.draft.knowledge = area.value;
  toast("Added. Press Save to keep it.");
});
document.addEventListener("input", (e) => {
  if (e.target.id === "wa-text") WA.draft[WA.phone] = e.target.value;
  if (e.target.id === "wa-know") WA.draft.knowledge = e.target.value;
  if (e.target.id === "wa-try") WA.draft.try = e.target.value;
  if (e.target.id === "wa-find") { WA.find = e.target.value; WA.sig = ""; waDraw(); }
});
document.addEventListener("submit", async (e) => {
  const form = e.target.closest("[data-waform]"); if (!form) return;
  e.preventDefault();
  const kind = form.dataset.waform;
  if (kind === "knowledge") { if (await waDo({ action: "knowledge", text: $("#wa-know").value }, "Saved")) delete WA.draft.knowledge; return; }
  if (WA.busy) return;
  const input = $("input", form), text = input.value.trim(); if (!text) return;
  WA.busy = true; input.value = "";
  if (kind === "send") {
    delete WA.draft[WA.phone];
    if (!(await waDo({ action: "send", phone: WA.phone, text }))) WA.draft[WA.phone] = text;
    WA.busy = false; WA.sig = ""; waDraw(); return;
  }
  delete WA.draft.try; WA.turns.push({ dir: "in", text, who: "You" }); waDraw();
  try {
    const r = await waApi("/chats", { action: "test", turns: WA.turns.map(({ dir, text: t }) => ({ dir, text: t })) });
    WA.turns.push({ dir: "out", text: r.answer.reply, who: r.answer.handoff ? "Bot, would ask staff to step in" : "Bot" });
  } catch (er) { toast(er.message, true); }
  WA.busy = false; waDraw();
});
