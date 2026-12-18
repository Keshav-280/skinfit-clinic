import "server-only";
import { botAnswer } from "@/src/lib/wa/bot";
import { botMayReply, type ParsedWebhook, type WaIncoming } from "@/src/lib/wa/core";
import { sendText } from "@/src/lib/wa/send";
import { botRepliesLastHour, botSettings, ensureLead, flagNeedsStaff, getChat, history, recordMessage, setStatus } from "@/src/lib/wa/store";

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

export async function handleWebhook(parsed: ParsedWebhook): Promise<void> {
  for (const s of parsed.statuses) await setStatus(s.waId, s.status);
  for (const m of parsed.messages) {
    const fresh = await recordMessage({ phone: m.phone, name: m.name, waId: m.waId, dir: m.dir, sender: m.dir === "in" ? "customer" : "phone", text: m.text, at: m.at, mediaId: m.mediaId, mediaType: m.mediaType });
    if (!fresh || m.dir !== "in") continue;
    await ensureLead(m);
    await reply(m);
  }
}
