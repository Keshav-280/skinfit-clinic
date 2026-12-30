import "server-only";
import { pushStaff } from "@/src/lib/wa/push";
import { bookFromChat } from "@/src/lib/crm/botBooking";
import { getReminderSettings } from "@/src/lib/crm/reminders";
import { kaiceoAddLeads, kaiceoBotNote } from "@/src/lib/crm/waLeads";
import { botAnswer } from "@/src/lib/wa/bot";
import { botMayReply, optCommand, START_REPLY, STOP_REPLY, type ParsedWebhook, type WaIncoming } from "@/src/lib/wa/core";
import { fetchMedia, sendDocument, sendText } from "@/src/lib/wa/send";
import { addLeadNote, alreadySent, noteFromBot, botRepliesLastHour, botSettings, ensureLead, flagNeedsStaff, getChat, history, optedOut, recordMessage, setOptOut, setStatus } from "@/src/lib/wa/store";

/* staff are alerted when the bot is not going to deal with a message by itself */
const alertStaff = (m: WaIncoming, why: string) => pushStaff(why, m.name || "A client", "chat-" + m.phone, "/crm#/whatsapp");

async function reply(m: WaIncoming): Promise<void> {
  const [settings, chat, count] = await Promise.all([botSettings(), getChat(m.phone), botRepliesLastHour(m.phone)]);
  if (!chat || !botMayReply({ botOnEverywhere: settings.enabled, botOnChat: chat.botOn, lastHumanAt: chat.lastHumanAt, botRepliesLastHour: count })) {
    await alertStaff(m, "New WhatsApp message");
    return;
  }
  const turns = await history(m.phone);
  // a newer message has arrived meanwhile: that one gets the answer
  if (turns[turns.length - 1]?.text !== m.text) return;
  const calendar = await getReminderSettings();
  const answer = await botAnswer(settings.knowledge, turns, settings.photos ? await photoOf(m) : undefined, calendar.botBooking);
  if (!answer) {
    await alertStaff(m, "WhatsApp: needs you");
    return flagNeedsStaff(m.phone);
  }
  // when the person has just said yes to a time, the system's own message replaces the model's wording
  const booked = calendar.botBooking && answer.booking ? await bookFromChat(m.phone, chat.name, answer.booking, answer.concern, calendar.botStaffId) : null;
  if (booked && !booked.ok) answer.handoff = answer.handoff || booked.handoff;
  for (const text of booked ? [booked.text] : answer.replies) {
    const sent = await sendText(m.phone, text);
    if (!sent.ok) {
      console.error("[wa send]", sent.detail);
      await alertStaff(m, "WhatsApp: needs you");
      return flagNeedsStaff(m.phone);
    }
    await recordMessage({ phone: m.phone, waId: sent.messageId, dir: "out", sender: "bot", text });
  }
  await noteFromBot(m.phone, answer);
  await kaiceoBotNote(m.phone, answer);
  if (answer.sendBrochure && settings.brochure) await brochure(m.phone, settings.brochure);
  if (answer.handoff) {
    await alertStaff(m, "WhatsApp: needs you");
    await flagNeedsStaff(m.phone);
  }
}

async function photoOf(m: WaIncoming): Promise<string | undefined> {
  if (!m.mediaId || !/^image\/(jpeg|png|webp)$/.test(m.mediaType)) return undefined;
  const file = await fetchMedia(m.mediaId);
  if (!file || file.body.byteLength > 5_000_000) return undefined;
  return `data:${m.mediaType};base64,${Buffer.from(file.body).toString("base64")}`;
}

/** The brochure goes once to each person. */
async function brochure(phone: string, name: string): Promise<void> {
  const text = "[document] " + name;
  if (await alreadySent(phone, text)) return;
  const base = process.env.WA_PUBLIC_URL?.trim() || "https://my.skinfitwellness.in";
  const sent = await sendDocument(phone, `${base}/api/whatsapp/brochure`, name);
  if (sent.ok) await recordMessage({ phone, waId: sent.messageId, dir: "out", sender: "bot", text });
  else console.error("[wa send]", sent.detail);
}

/** "Stop messages" and "START" are acted on at once, whether or not the bot is on. */
async function optOutOrIn(m: WaIncoming): Promise<boolean> {
  const command = optCommand(m.text);
  if (!command || (command === "start" && !(await optedOut(m.phone)))) return false;
  await setOptOut(m.phone, command === "stop");
  const date = new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
  await addLeadNote(m.phone.slice(-10), `${command === "stop" ? "Asked to stop messages" : "Allowed messages again"} ${date}`);
  const text = command === "stop" ? STOP_REPLY : START_REPLY;
  const sent = await sendText(m.phone, text);
  if (sent.ok) await recordMessage({ phone: m.phone, waId: sent.messageId, dir: "out", sender: "bot", text });
  else console.error("[wa send]", sent.detail);
  return true;
}

export async function handleWebhook(parsed: ParsedWebhook): Promise<void> {
  for (const s of parsed.statuses) await setStatus(s.waId, s.status);
  for (const m of parsed.messages) {
    const fresh = await recordMessage({ phone: m.phone, name: m.name, waId: m.waId, dir: m.dir, sender: m.dir === "in" ? "customer" : "phone", text: m.text, at: m.at, mediaId: m.mediaId, mediaType: m.mediaType });
    if (!fresh || m.dir !== "in") continue;
    if (await ensureLead(m)) await kaiceoAddLeads();
    if (await optOutOrIn(m)) continue;
    await reply(m);
  }
}
