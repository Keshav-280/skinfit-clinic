import "server-only";
import { botAnswer } from "@/src/lib/wa/bot";
import { botMayReply, optCommand, START_REPLY, STOP_REPLY, type ParsedWebhook, type WaIncoming } from "@/src/lib/wa/core";
import { sendText } from "@/src/lib/wa/send";
import { addLeadNote, botRepliesLastHour, botSettings, ensureLead, flagNeedsStaff, getChat, history, optedOut, recordMessage, setOptOut, setStatus } from "@/src/lib/wa/store";

async function reply(m: WaIncoming): Promise<void> {
  const [settings, chat, count] = await Promise.all([botSettings(), getChat(m.phone), botRepliesLastHour(m.phone)]);
  if (!chat || !botMayReply({ botOnEverywhere: settings.enabled, botOnChat: chat.botOn, lastHumanAt: chat.lastHumanAt, botRepliesLastHour: count })) return;
  const turns = await history(m.phone);
  // a newer message has arrived meanwhile: that one gets the answer
  if (turns[turns.length - 1]?.text !== m.text) return;
  const answer = await botAnswer(settings.knowledge, turns);
  if (!answer) return flagNeedsStaff(m.phone);
  const sent = await sendText(m.phone, answer.reply);
  if (!sent.ok) {
    console.error("[wa send]", sent.detail);
    return flagNeedsStaff(m.phone);
  }
  await recordMessage({ phone: m.phone, waId: sent.messageId, dir: "out", sender: "bot", text: answer.reply });
  if (answer.handoff) await flagNeedsStaff(m.phone);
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
    await ensureLead(m);
    if (await optOutOrIn(m)) continue;
    await reply(m);
  }
}
