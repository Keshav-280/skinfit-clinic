import { sql } from "drizzle-orm";
import { db } from "@/src/db";

/**
 * WhatsApp tables are created on first use (idempotent DDL), like the reminder tables, so no manual
 * migration is needed on deploy. Consent is its own table: the patient's yes is kept apart from the
 * email choice.
 */
const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS whatsapp_prefs (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    opted_in boolean NOT NULL,
    answered_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS whatsapp_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    template text NOT NULL,
    dedupe_key text,
    wa_message_id text,
    status text NOT NULL DEFAULT 'queued',
    error text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_messages_dedupe_uidx ON whatsapp_messages (dedupe_key) WHERE dedupe_key IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS whatsapp_messages_wa_id_idx ON whatsapp_messages (wa_message_id)`,
  `CREATE INDEX IF NOT EXISTS whatsapp_messages_user_idx ON whatsapp_messages (user_id, created_at)`,
];

let ready: Promise<void> | null = null;

export function ensureWhatsappSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      for (const statement of STATEMENTS) await db.execute(sql.raw(statement));
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}
