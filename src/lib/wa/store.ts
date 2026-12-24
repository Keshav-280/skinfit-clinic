import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/src/db";
import type { ChatTurn, WaIncoming } from "@/src/lib/wa/core";

/** Test tables, separate from the CRM records. Created on first use. */
const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS wa_chats (
    phone text PRIMARY KEY,
    name text NOT NULL DEFAULT '',
    bot_on boolean NOT NULL DEFAULT true,
    needs_staff boolean NOT NULL DEFAULT false,
    unread integer NOT NULL DEFAULT 0,
    last_text text NOT NULL DEFAULT '',
    last_at timestamptz NOT NULL DEFAULT now(),
    last_in_at timestamptz,
    last_human_at timestamptz
  )`,
  `CREATE TABLE IF NOT EXISTS wa_log (
    id bigserial PRIMARY KEY,
    phone text NOT NULL,
    wa_id text UNIQUE,
    dir text NOT NULL,
    sender text NOT NULL,
    body text NOT NULL,
    status text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE wa_log ADD COLUMN IF NOT EXISTS media_id text NOT NULL DEFAULT ''`,
  `ALTER TABLE wa_log ADD COLUMN IF NOT EXISTS media_type text NOT NULL DEFAULT ''`,
  `CREATE INDEX IF NOT EXISTS wa_log_phone_idx ON wa_log (phone, id)`,
  `CREATE TABLE IF NOT EXISTS wa_leads (
    phone text PRIMARY KEY,
    name text NOT NULL,
    interest text NOT NULL DEFAULT '',
    source text NOT NULL,
    notes text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS wa_settings (key text PRIMARY KEY, value text NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS wa_optout (phone text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now())`,
];

let ready: Promise<void> | null = null;
function ensure(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      for (const s of STATEMENTS) await db.execute(sql.raw(s));
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

type Row = Record<string, unknown>;
async function rows(query: ReturnType<typeof sql>): Promise<Row[]> {
  await ensure();
  const res = await db.execute(query);
  return (res.rows ?? []) as Row[];
}
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

export type WaChat = { phone: string; name: string; botOn: boolean; needsStaff: boolean; unread: number; lastText: string; lastAt: string | null; lastInAt: string | null; lastHumanAt: string | null };
export type WaMessage = { id: number; dir: "in" | "out"; sender: string; text: string; status: string; at: string | null; mediaId: string; mediaType: string };

const toChat = (r: Row): WaChat => ({
  phone: String(r.phone), name: String(r.name), botOn: r.bot_on === true, needsStaff: r.needs_staff === true, unread: Number(r.unread),
  lastText: String(r.last_text), lastAt: iso(r.last_at), lastInAt: iso(r.last_in_at), lastHumanAt: iso(r.last_human_at),
});

export async function listChats(): Promise<WaChat[]> {
  return (await rows(sql`SELECT * FROM wa_chats ORDER BY last_at DESC LIMIT 200`)).map(toChat);
}

export async function getChat(phone: string): Promise<WaChat | null> {
  const [r] = await rows(sql`SELECT * FROM wa_chats WHERE phone = ${phone}`);
  return r ? toChat(r) : null;
}

export async function listMessages(phone: string, limit = 100): Promise<WaMessage[]> {
  const data = await rows(sql`SELECT * FROM (SELECT * FROM wa_log WHERE phone = ${phone} ORDER BY id DESC LIMIT ${limit}) t ORDER BY id ASC`);
  return data.map((r) => ({ id: Number(r.id), dir: r.dir === "in" ? "in" : "out", sender: String(r.sender), text: String(r.body), status: String(r.status), at: iso(r.created_at), mediaId: String(r.media_id ?? ""), mediaType: String(r.media_type ?? "") }));
}

export async function history(phone: string): Promise<ChatTurn[]> {
  return (await listMessages(phone, 14)).map((m) => ({ dir: m.dir, text: m.text }));
}

/**
 * Saves one message and updates its chat. Returns false when this message was already saved
 * (providers send the same webhook again if we are slow), so it is never answered twice.
 */
export async function recordMessage(m: { phone: string; name?: string; waId: string | null; dir: "in" | "out"; sender: "customer" | "bot" | "staff" | "phone"; text: string; at?: string; mediaId?: string; mediaType?: string }): Promise<boolean> {
  const at = m.at ?? new Date().toISOString();
  const ins = await rows(sql`INSERT INTO wa_log (phone, wa_id, dir, sender, body, created_at, media_id, media_type)
    VALUES (${m.phone}, ${m.waId}, ${m.dir}, ${m.sender}, ${m.text}, ${at}::timestamptz, ${m.mediaId ?? ""}, ${m.mediaType ?? ""}) ON CONFLICT (wa_id) DO NOTHING RETURNING id`);
  if (!ins.length) return false;
  const incoming = m.dir === "in";
  const human = m.sender === "staff" || m.sender === "phone";
  await rows(sql`INSERT INTO wa_chats (phone, name, unread, last_text, last_at, last_in_at, last_human_at)
    VALUES (${m.phone}, ${m.name ?? ""}, ${incoming ? 1 : 0}, ${m.text.slice(0, 200)}, ${at}::timestamptz,
      ${incoming ? at : null}::timestamptz, ${human ? at : null}::timestamptz)
    ON CONFLICT (phone) DO UPDATE SET
      name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE wa_chats.name END,
      unread = CASE WHEN ${incoming} THEN wa_chats.unread + 1 WHEN ${human} THEN 0 ELSE wa_chats.unread END,
      needs_staff = CASE WHEN ${human} THEN false ELSE wa_chats.needs_staff END,
      last_text = EXCLUDED.last_text,
      last_at = GREATEST(wa_chats.last_at, EXCLUDED.last_at),
      last_in_at = COALESCE(EXCLUDED.last_in_at, wa_chats.last_in_at),
      last_human_at = COALESCE(EXCLUDED.last_human_at, wa_chats.last_human_at)`);
  return true;
}

export async function setStatus(waId: string, status: string): Promise<void> {
  await rows(sql`UPDATE wa_log SET status = ${status} WHERE wa_id = ${waId} AND status <> 'read'`);
}

export async function mediaKnown(mediaId: string): Promise<boolean> {
  return (await rows(sql`SELECT 1 AS x FROM wa_log WHERE media_id = ${mediaId} LIMIT 1`)).length > 0;
}

export async function botRepliesLastHour(phone: string): Promise<number> {
  const [r] = await rows(sql`SELECT count(*)::int AS n FROM wa_log WHERE phone = ${phone} AND sender = 'bot' AND created_at > now() - interval '1 hour'`);
  return Number(r?.n ?? 0);
}

export async function markRead(phone: string): Promise<void> {
  await rows(sql`UPDATE wa_chats SET unread = 0 WHERE phone = ${phone}`);
}
export async function setChatBot(phone: string, on: boolean): Promise<void> {
  await rows(sql`UPDATE wa_chats SET bot_on = ${on}, last_human_at = CASE WHEN ${on} THEN NULL ELSE last_human_at END WHERE phone = ${phone}`);
}
export async function flagNeedsStaff(phone: string): Promise<void> {
  await rows(sql`UPDATE wa_chats SET needs_staff = true WHERE phone = ${phone}`);
}

export type BotSettings = { enabled: boolean; knowledge: string };

/** The bot is off until someone on the staff turns it on. */
export async function botSettings(): Promise<BotSettings> {
  const data = await rows(sql`SELECT key, value FROM wa_settings`);
  const map = new Map(data.map((r) => [String(r.key), String(r.value)]));
  return { enabled: map.get("bot_enabled") === "1", knowledge: map.get("knowledge") ?? "" };
}
export async function saveSetting(key: "bot_enabled" | "knowledge" | "sheet_seeded", value: string): Promise<void> {
  await rows(sql`INSERT INTO wa_settings (key, value) VALUES (${key}, ${value}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`);
}

export type TestLead = { phone: string; name: string; interest: string; source: string; notes: string; createdAt: string };

/** Adds a person to the test list. Returns false if the number is already there. */
export async function addLead(l: TestLead): Promise<boolean> {
  const r = await rows(sql`INSERT INTO wa_leads (phone, name, interest, source, notes, created_at)
    VALUES (${l.phone}, ${l.name}, ${l.interest}, ${l.source}, ${l.notes}, ${l.createdAt}::timestamptz) ON CONFLICT (phone) DO NOTHING RETURNING phone`);
  return r.length > 0;
}

export async function addLeadNote(phone: string, note: string): Promise<void> {
  await rows(sql`UPDATE wa_leads SET notes = right(concat_ws(' | ', NULLIF(notes, ''), ${note}::text), 2000) WHERE phone = ${phone}`);
}

export async function listLeads() {
  const data = await rows(sql`SELECT * FROM wa_leads ORDER BY created_at DESC LIMIT 3000`);
  return data.map((r) => ({ firstName: String(r.name), lastName: "", phone: String(r.phone), interest: String(r.interest), source: String(r.source), notes: String(r.notes), createdAt: iso(r.created_at) }));
}

/** A new person who messages the number appears in the test list. */
export async function ensureLead(m: WaIncoming): Promise<void> {
  const ten = m.phone.slice(-10);
  if (ten.length !== 10) return;
  await addLead({ phone: ten, name: m.name || "WhatsApp " + ten.slice(-4), interest: "", source: "WhatsApp", notes: "", createdAt: m.at });
}

/* people who asked us to stop, kept by their 10-digit number */
const ten = (phone: string) => phone.replace(/\D/g, "").slice(-10);
export async function setOptOut(phone: string, out: boolean): Promise<void> {
  if (out) await rows(sql`INSERT INTO wa_optout (phone) VALUES (${ten(phone)}) ON CONFLICT (phone) DO NOTHING`);
  else await rows(sql`DELETE FROM wa_optout WHERE phone = ${ten(phone)}`);
}
export async function optedOut(phone: string): Promise<boolean> {
  return (await rows(sql`SELECT 1 AS x FROM wa_optout WHERE phone = ${ten(phone)}`)).length > 0;
}
export async function sheetSeeded(): Promise<boolean> {
  return (await rows(sql`SELECT 1 AS x FROM wa_settings WHERE key = 'sheet_seeded'`)).length > 0;
}
