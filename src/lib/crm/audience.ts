import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/src/db";
import { ensureCrmSchema } from "@/src/lib/crm/schema";

export const AUDIENCE_GROUPS = ["tocall", "contacted", "booked", "clients"] as const;

/**
 * Who a Kaiceo campaign would go to: lead stages and/or clients, newest first. Left out: people who asked
 * to stop, anyone messaged in bulk in the last 7 days, and numbers that are not ten digits.
 */
export async function kaiceoAudience(groups: string[], limit: number): Promise<Array<{ phone: string; name: string }>> {
  const stages = groups.filter((g) => g !== "clients" && (AUDIENCE_GROUPS as readonly string[]).includes(g));
  const clients = groups.includes("clients");
  if (!stages.length && !clients) return [];
  await ensureCrmSchema();
  const stageList = sql.join((stages.length ? stages : [""]).map((s) => sql`${s}`), sql`, `);
  const res = await db.execute(sql`
    SELECT phone, max(name) AS name FROM (
      SELECT right(regexp_replace(coalesce(data->>'phone', ''), '[^0-9]', '', 'g'), 10) AS phone,
        coalesce(data->>'firstName', '') AS name, coalesce(data->>'createdAt', '') AS at
      FROM crm_records
      WHERE deleted = false AND ((collection = 'leads' AND data->>'stage' IN (${stageList})) OR (${clients}::boolean AND collection = 'clients'))
    ) p
    WHERE length(phone) = 10
      AND NOT EXISTS (SELECT 1 FROM wa_optout o WHERE o.phone = p.phone)
      AND NOT EXISTS (SELECT 1 FROM wa_campaign_sends s WHERE s.phone = p.phone AND s.created_at > now() - interval '7 days')
    GROUP BY phone ORDER BY max(at) DESC LIMIT ${limit}`);
  return (res.rows as Record<string, unknown>[]).map((r) => ({ phone: String(r.phone), name: String(r.name) }));
}
