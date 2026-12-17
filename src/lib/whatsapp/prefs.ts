import { sql } from "drizzle-orm";
import { db } from "@/src/db";
import { ensureWhatsappSchema } from "@/src/lib/whatsapp/schema";

/** true = said yes, false = said no, null = not asked yet. */
export async function getWhatsappChoice(userId: string): Promise<boolean | null> {
  await ensureWhatsappSchema();
  const res = await db.execute(sql`SELECT opted_in FROM whatsapp_prefs WHERE user_id = ${userId}`);
  const row = res.rows[0];
  return row ? row.opted_in === true : null;
}

export async function setWhatsappChoice(userId: string, optedIn: boolean): Promise<void> {
  await ensureWhatsappSchema();
  await db.execute(
    sql`INSERT INTO whatsapp_prefs (user_id, opted_in) VALUES (${userId}, ${optedIn})
        ON CONFLICT (user_id) DO UPDATE SET opted_in = EXCLUDED.opted_in, updated_at = now()`
  );
}
