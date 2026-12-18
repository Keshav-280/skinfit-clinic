import "server-only";
import type { Enquiry } from "@/src/lib/wa/enquiry";
import { addLead, addLeadNote } from "@/src/lib/wa/store";

/** Adds the person to the test list. Someone already there gets a note instead of a second entry. */
export async function saveEnquiry(e: Enquiry): Promise<void> {
  const line = `Website form ${new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}: ${e.concern}, ${e.clinic}. WhatsApp messages: ${e.whatsappOk ? "yes" : "no"}`;
  const fresh = await addLead({ phone: e.phone, name: e.name, interest: e.concern, source: "Website form", notes: line, createdAt: new Date().toISOString() });
  if (!fresh) await addLeadNote(e.phone, line);
}
