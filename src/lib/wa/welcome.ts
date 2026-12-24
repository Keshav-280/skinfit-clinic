import "server-only";
import { welcomeValues } from "@/src/lib/wa/core";
import { sendTemplate } from "@/src/lib/wa/send";
import { addLeadNote, optedOut, recordMessage } from "@/src/lib/wa/store";

/**
 * The first message to a new enquiry, using the approved template named in WA_LEAD_TEMPLATE.
 * Does nothing while that is empty, or for someone who asked us to stop. `phone` is 10 digits.
 */
export async function sendWelcome(phone: string, name: string, interest: string): Promise<boolean> {
  const template = process.env.WA_LEAD_TEMPLATE?.trim();
  if (!template || (await optedOut(phone))) return false;
  const [first, concern] = welcomeValues(name, interest);
  const sent = await sendTemplate("91" + phone, template, process.env.WA_LEAD_TEMPLATE_LANG?.trim() || "en", [first, concern]);
  if (!sent.ok) {
    console.error("[wa welcome]", sent.detail);
    await addLeadNote(phone, "Welcome message not sent: " + sent.detail.slice(0, 120));
    return false;
  }
  await recordMessage({ phone: "91" + phone, name, waId: sent.messageId, dir: "out", sender: "bot", text: `Welcome message sent to ${first} about ${concern}` });
  return true;
}
