/**
 * Sends one WhatsApp template message to a patient (the rules are in notifyCore.ts). Never throws.
 */
import { eq, sql } from "drizzle-orm";
import { db } from "@/src/db";
import { users } from "@/src/db/schema";
import { sendTemplateMessage, whatsappConfigured } from "@/src/lib/whatsapp/cloudApi";
import { runNotify, type NotifyDeps, type NotifyInput, type NotifyResult } from "@/src/lib/whatsapp/notifyCore";
import { getWhatsappChoice } from "@/src/lib/whatsapp/prefs";
import { ensureWhatsappSchema } from "@/src/lib/whatsapp/schema";

const realDeps: NotifyDeps = {
  configured: whatsappConfigured,
  choice: getWhatsappChoice,
  phone: async (userId) => {
    const [row] = await db
      .select({ countryCode: users.phoneCountryCode, phone: users.phone })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return row ?? null;
  },
  claim: async (userId, template, dedupeKey) => {
    await ensureWhatsappSchema();
    const res = await db.execute(
      sql`INSERT INTO whatsapp_messages (user_id, template, dedupe_key) VALUES (${userId}, ${template}, ${dedupeKey})
          ON CONFLICT DO NOTHING RETURNING id`
    );
    const id = res.rows[0]?.id;
    return id ? String(id) : null;
  },
  send: sendTemplateMessage,
  finish: async (id, result) => {
    await db.execute(
      result.ok
        ? sql`UPDATE whatsapp_messages SET status = 'sent', wa_message_id = ${result.messageId}, updated_at = now() WHERE id = ${id}`
        : sql`UPDATE whatsapp_messages SET status = 'failed', error = ${`${result.reason} ${result.detail ?? ""}`.trim().slice(0, 300)}, updated_at = now() WHERE id = ${id}`
    );
  },
};

export const notifyWhatsApp = (input: NotifyInput): Promise<NotifyResult> => runNotify(input, realDeps);
