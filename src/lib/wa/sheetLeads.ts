import "server-only";
import LEADS from "@/src/lib/wa/leadReader.generated";
import { addLead } from "@/src/lib/wa/store";

type Person = { name: string; phone: string; interest: string; notes: string; createdAt: string };

/** Adds the people in these sheet rows who are not yet in the test list. */
export async function sheetRows(rows: unknown[][]): Promise<{ added: number; already: number }> {
  const found = LEADS.fresh(LEADS.readRows(rows).people, new Set()) as { add: Person[] };
  let added = 0;
  for (const x of found.add) {
    if (await addLead({ phone: x.phone, name: x.name || "Lead " + x.phone.slice(-4), interest: x.interest, source: "Instagram ad", notes: x.notes, createdAt: x.createdAt || new Date().toISOString() })) added++;
  }
  return { added, already: found.add.length - added };
}
