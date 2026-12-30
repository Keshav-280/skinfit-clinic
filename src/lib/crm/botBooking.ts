import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/src/db";
import { bookingTimes, sayWhen, staffFree, type Busy, type StaffHours } from "@/src/lib/crm/botBookingRules";
import { ensureCrmSchema } from "@/src/lib/crm/schema";
import { kaiceoAddLeads } from "@/src/lib/crm/waLeads";
import type { BotBooking } from "@/src/lib/wa/core";

/** Puts a visit the person confirmed on WhatsApp into the Kaiceo calendar. The text is what the person is told. */
export type BookResult = { ok: true; text: string } | { ok: false; text: string; handoff: boolean };
type Row = Record<string, unknown>;

const TEAM = "I could not book that just now. Our team will confirm your visit shortly.";

export async function bookFromChat(phone: string, name: string, b: BotBooking, concern: string, staffId: string, now = new Date()): Promise<BookResult> {
  try {
    const t = bookingTimes(b, now);
    if (t === "past") return { ok: false, handoff: false, text: "That time has passed. Which other time would suit you?" };
    if (t === "closed") return { ok: false, handoff: false, text: "We are open 10 AM to 8 PM. Which time in those hours suits you?" };
    if (t === "far") return { ok: false, handoff: false, text: "We book up to two months ahead. Which earlier date suits you?" };
    const ten = phone.replace(/\D/g, "").slice(-10);
    if (ten.length !== 10 || !staffId) return { ok: false, handoff: true, text: TEAM };
    await ensureCrmSchema();
    await kaiceoAddLeads();

    const [staff] = (await db.execute(sql`SELECT data FROM crm_records WHERE collection = 'staff' AND id = ${staffId} AND deleted = false`)).rows as Row[];
    if (!staff) return { ok: false, handoff: true, text: TEAM };
    const digits = sql`right(regexp_replace(coalesce(data->>'phone', ''), '[^0-9]', '', 'g'), 10)`;
    const people = (await db.execute(sql`SELECT collection, id FROM crm_records
      WHERE collection IN ('clients', 'leads') AND deleted = false AND ${digits} = ${ten} ORDER BY collection`)).rows as Row[];
    const person = people[0]; // "clients" sorts before "leads"
    if (!person) return { ok: false, handoff: true, text: TEAM };
    const mine = sql.join(people.map((p) => sql`${String(p.id)}`), sql`, `);

    const [ahead] = (await db.execute(sql`SELECT data->>'start' AS start FROM crm_records WHERE collection = 'appointments' AND deleted = false
      AND data->>'status' IN ('scheduled', 'confirmed') AND (data->>'clientId' IN (${mine}) OR data->>'leadId' IN (${mine}))
      AND NULLIF(data->>'start', '')::timestamptz > ${now.toISOString()}::timestamptz ORDER BY NULLIF(data->>'start', '')::timestamptz LIMIT 1`)).rows as Row[];
    // said yes twice: the visit is already there
    if (ahead && Date.parse(String(ahead.start)) === Date.parse(t.start)) return { ok: true, text: `Your visit is booked for ${sayWhen(t.start)}. See you then.` };
    if (ahead) return { ok: false, handoff: true, text: `You already have a visit on ${sayWhen(String(ahead.start))}. Our team will help you change it.` };

    const theirs = (await db.execute(sql`SELECT data FROM crm_records WHERE collection = 'appointments' AND deleted = false
      AND data->>'staffId' = ${staffId}`)).rows as Row[];
    if (!staffFree(staff.data as StaffHours, b, t, theirs.map((r) => r.data as Busy))) {
      return { ok: false, handoff: false, text: "That time is not free. Which other time would suit you?" };
    }

    const lead = String(person.collection) === "leads";
    const id = `bot${ten}-${Date.parse(t.start)}`;
    const visit = {
      id, clientId: lead ? "" : String(person.id), leadId: lead ? String(person.id) : "", start: t.start, end: t.end,
      for: concern || "Consultation", type: "Consultation", staffId, status: "scheduled", room: "", clinic: b.clinic,
      notes: `Booked by the WhatsApp bot for ${b.clinic}${name ? " (" + name + ")" : ""}. Please check.`,
    };
    const made = await db.execute(sql`INSERT INTO crm_records (collection, id, data, version, seq)
      VALUES ('appointments', ${id}, ${JSON.stringify(visit)}::jsonb, 1, nextval('crm_seq')) ON CONFLICT (collection, id) DO NOTHING RETURNING id`);
    if (made.rows.length && lead) {
      await db.execute(sql`UPDATE crm_records SET data = data || '{"stage":"booked"}'::jsonb, version = version + 1, seq = nextval('crm_seq'), updated_at = now()
        WHERE collection = 'leads' AND id = ${String(person.id)} AND data->>'stage' <> 'came'`);
    }
    return { ok: true, text: `Your visit is booked: ${sayWhen(t.start)}, ${b.clinic}. Reply here if you need to change it.` };
  } catch (e) {
    console.error("[wa booking]", e);
    return { ok: false, handoff: true, text: TEAM };
  }
}
