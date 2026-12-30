import "server-only";
import { kaiceoAddLeads } from "@/src/lib/crm/waLeads";
import LEADS from "@/src/lib/wa/leadReader.generated";
import { toWelcome } from "@/src/lib/wa/core";
import { pushStaff } from "@/src/lib/wa/push";
import { addLead, saveSetting, sheetSeeded } from "@/src/lib/wa/store";
import { sendWelcome } from "@/src/lib/wa/welcome";

type Person = { name: string; phone: string; interest: string; notes: string; createdAt: string };

/** Adds the people in these sheet rows who are not yet in the test list, and welcomes the fresh ones. */
export async function sheetRows(rows: unknown[][]): Promise<{ added: number; already: number; welcomed: number }> {
  const found = LEADS.fresh(LEADS.readRows(rows).people, new Set()) as { add: Person[] };
  const firstSync = !(await sheetSeeded());
  const added: Person[] = [];
  for (const x of found.add) {
    if (await addLead({ phone: x.phone, name: x.name || "Lead " + x.phone.slice(-4), interest: x.interest, source: "Instagram ad", notes: x.notes, createdAt: x.createdAt || new Date().toISOString() })) added.push(x);
  }
  if (firstSync && found.add.length) await saveSetting("sheet_seeded", new Date().toISOString());
  if (added.length) await kaiceoAddLeads();
  // the first sync brings the whole old list across: nothing new to shout about
  if (!firstSync && added.length) await pushStaff(added.length === 1 ? "New lead: " + (added[0].name || added[0].phone) : added.length + " new leads", "From an ad. Open Kaiceo to call.", "lead", "/crm#/leads");
  let welcomed = 0;
  for (const x of toWelcome(added, { firstSync })) {
    if (await sendWelcome(x.phone, x.name, x.interest)) welcomed++;
  }
  return { added: added.length, already: found.add.length - added.length, welcomed };
}
