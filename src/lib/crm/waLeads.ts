import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/src/db";
import { ensureCrmSchema } from "@/src/lib/crm/schema";

/**
 * Sheet, website and WhatsApp leads join the leads of Kaiceo (the clinic CRM).
 * A person whose phone number is already a client or a lead is left alone, and a lead that staff deleted
 * is not brought back (its row is still there, marked deleted).
 */

/** Creates a Kaiceo lead for every collected lead it does not know yet. Returns how many. Never throws. */
export async function kaiceoAddLeads(): Promise<number> {
  try {
    await ensureCrmSchema();
    const res = await db.execute(sql`
      WITH known AS (
        SELECT DISTINCT right(regexp_replace(coalesce(data->>'phone', ''), '[^0-9]', '', 'g'), 10) AS phone
        FROM crm_records WHERE collection IN ('clients', 'leads') AND deleted = false
      )
      INSERT INTO crm_records (collection, id, data, version, seq)
      SELECT 'leads', 'wa' || w.phone, jsonb_build_object(
          'id', 'wa' || w.phone, 'firstName', w.name, 'lastName', '', 'phone', w.phone, 'email', '',
          'interest', w.interest, 'source', w.source, 'salesPerson', '',
          'notes', concat_ws(' | ', NULLIF(w.ai_note, ''), NULLIF(w.notes, '')),
          'stage', CASE w.stage WHEN 'open' THEN 'tocall' WHEN 'not_interested' THEN 'lost' ELSE 'contacted' END,
          'createdAt', to_char(w.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
          'from', 'wa'
        ), 1, nextval('crm_seq')
      FROM wa_leads w
      WHERE w.phone NOT IN (SELECT phone FROM known)
      ON CONFLICT (collection, id) DO NOTHING
      RETURNING id`);
    return res.rows?.length ?? 0;
  } catch (e) {
    console.error("[kaiceo leads]", e);
    return 0;
  }
}

/** What the bot learned in a chat shows on the Kaiceo lead; a booking or callback request goes back to "To call". */
export async function kaiceoBotNote(phone: string, a: { concern: string; note: string; intent: string }): Promise<void> {
  const ten = phone.replace(/\D/g, "").slice(-10);
  const toCall = a.intent === "booking" || a.intent === "callback";
  const lost = a.intent === "not_interested";
  if (ten.length !== 10 || (!a.concern && !a.note && !toCall && !lost)) return;
  try {
    await ensureCrmSchema();
    await db.execute(sql`
      UPDATE crm_records SET
        data = data || jsonb_build_object(
          'interest', coalesce(NULLIF(data->>'interest', ''), ${a.concern}::text),
          'notes', CASE WHEN ${a.note}::text = '' OR strpos(coalesce(data->>'notes', ''), ${a.note}::text) > 0
            THEN coalesce(data->>'notes', '')
            ELSE right(concat_ws(' | ', NULLIF(data->>'notes', ''), ${a.note}::text), 2000) END,
          'stage', CASE
            WHEN ${toCall}::boolean AND data->>'stage' IN ('contacted', 'lost') THEN 'tocall'
            WHEN ${lost}::boolean AND data->>'stage' IN ('tocall', 'contacted') THEN 'lost'
            ELSE data->>'stage' END
        ),
        version = version + 1, seq = nextval('crm_seq'), updated_at = now()
      WHERE collection = 'leads' AND deleted = false
        AND right(regexp_replace(coalesce(data->>'phone', ''), '[^0-9]', '', 'g'), 10) = ${ten}`);
  } catch (e) {
    console.error("[kaiceo note]", e);
  }
}
