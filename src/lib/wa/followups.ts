import "server-only";
import { dueFollowUp } from "@/src/lib/wa/core";
import { sendText } from "@/src/lib/wa/send";
import { botSettings, claimFollowUp, quietChats, recordMessage } from "@/src/lib/wa/store";

/** Nudges people who went quiet after the bot's reply. Off until staff switch it on. */
export async function runFollowUps(): Promise<{ sent: number }> {
  const settings = await botSettings();
  if (!settings.enabled || !settings.followups) return { sent: 0 };
  let sent = 0;
  for (const c of await quietChats()) {
    const text = dueFollowUp({ sent: c.followups, lastSender: c.lastSender, lastAt: c.lastAt, lastInAt: c.lastInAt, needsStaff: c.needsStaff, botOnChat: c.botOn, lastHumanAt: c.lastHumanAt });
    if (!text || !(await claimFollowUp(c.phone, c.followups))) continue;
    const res = await sendText(c.phone, text);
    if (!res.ok) {
      console.error("[wa followup]", res.detail);
      continue;
    }
    await recordMessage({ phone: c.phone, waId: res.messageId, dir: "out", sender: "bot", text });
    sent++;
  }
  return { sent };
}
