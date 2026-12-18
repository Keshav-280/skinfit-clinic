import { sql } from "drizzle-orm";
import { db } from "@/src/db";

/**
 * CRM tables are created on first use (idempotent DDL, same as the WhatsApp tables), so no manual
 * migration is needed on deploy.
 *
 * crm_records: one row per record (client, appointment, invoice...) kept as JSON. `version` goes up by
 * one on every change so two people editing the same record cannot silently overwrite each other.
 * `seq` comes from one shared counter and lets other screens ask "what changed since I last looked".
 */
const STATEMENTS = [
  `CREATE SEQUENCE IF NOT EXISTS crm_seq`,
  `CREATE TABLE IF NOT EXISTS crm_records (
    collection text NOT NULL,
    id text NOT NULL,
    data jsonb NOT NULL DEFAULT '{}'::jsonb,
    version integer NOT NULL DEFAULT 1,
    seq bigint NOT NULL DEFAULT nextval('crm_seq'),
    deleted boolean NOT NULL DEFAULT false,
    updated_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (collection, id)
  )`,
  `CREATE INDEX IF NOT EXISTS crm_records_seq_idx ON crm_records (seq)`,
  `CREATE TABLE IF NOT EXISTS crm_counters (
    name text PRIMARY KEY,
    value bigint NOT NULL DEFAULT 0
  )`,
];

let ready: Promise<void> | null = null;

export function ensureCrmSchema(): Promise<void> {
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
