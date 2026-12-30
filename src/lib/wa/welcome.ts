import "server-only";
import { welcomeValues } from "@/src/lib/wa/core";
import { sendTemplate } from "@/src/lib/wa/send";
import { welcomeSettings, welcomeFill } from "@/src/lib/wa/welcomeRules";
import { addLeadNote, optedOut, readSetting, recordMessage } from "@/src/lib/wa/store";

export async function getWelcome() {
  try {
    return welcomeSettings(JSON.parse((await readSetting("welcome")) || "null"));
  } catch {
    return welcomeSettings(null);
  }
}

/**
 * The first message to a new enquiry: the approved message staff chose in Kaiceo.
 * Does nothing while it is off, or for someone who asked us to stop. `phone` is 10 digits.
 */
export async function sendWelcome(phone: string, name: string, interest: string): Promise<boolean> {
  const w = await getWelcome();
  if (!w.on || !w.template || (await optedOut(phone))) return false;
  const [first, concern] = welcomeValues(name, interest);
  const sent = await sendTemplate("91" + phone, w.template, w.language, welcomeFill(w.values, first, concern), w.image || undefined);
  if (!sent.ok) {
    console.error("[wa welcome]", sent.detail);
    await addLeadNote(phone, "Welcome message not sent: " + sent.detail.slice(0, 120));
    return false;
  }
  await recordMessage({ phone: "91" + phone, name, waId: sent.messageId, dir: "out", sender: "bot", text: `Welcome message sent to ${first} about ${concern}` });
  return true;
}
