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
  `ALTER TABLE wa_log ADD COLUMN IF NOT EXISTS by_name text NOT NULL DEFAULT ''`,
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
  `ALTER TABLE wa_leads ADD COLUMN IF NOT EXISTS stage text NOT NULL DEFAULT 'open'`,
  `ALTER TABLE wa_leads ADD COLUMN IF NOT EXISTS ai_note text NOT NULL DEFAULT ''`,
  `ALTER TABLE wa_chats ADD COLUMN IF NOT EXISTS followups integer NOT NULL DEFAULT 0`,
  `CREATE TABLE IF NOT EXISTS wa_files (key text PRIMARY KEY, name text NOT NULL, data bytea NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS wa_campaigns (id bigserial PRIMARY KEY, name text NOT NULL, template text NOT NULL, total integer NOT NULL, sent integer NOT NULL DEFAULT 0, failed integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS wa_campaign_sends (campaign_id bigint NOT NULL, phone text NOT NULL, wa_id text, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (campaign_id, phone))`,
  // what each campaign said and showed; the ones brought from Grexa also carry their own results
  `ALTER TABLE wa_campaigns ADD COLUMN IF NOT EXISTS body text NOT NULL DEFAULT ''`,
  `ALTER TABLE wa_campaigns ADD COLUMN IF NOT EXISTS picture_link text NOT NULL DEFAULT ''`,
  `ALTER TABLE wa_campaigns ADD COLUMN IF NOT EXISTS picture bytea`,
  `ALTER TABLE wa_campaigns ADD COLUMN IF NOT EXISTS picture_type text NOT NULL DEFAULT ''`,
  `ALTER TABLE wa_campaigns ADD COLUMN IF NOT EXISTS old_id text`,
  `ALTER TABLE wa_campaigns ADD COLUMN IF NOT EXISTS old_delivered integer NOT NULL DEFAULT 0`,
  `ALTER TABLE wa_campaigns ADD COLUMN IF NOT EXISTS old_read integer NOT NULL DEFAULT 0`,
  `ALTER TABLE wa_campaigns ADD COLUMN IF NOT EXISTS cost numeric NOT NULL DEFAULT 0`,
  `ALTER TABLE wa_campaigns ADD COLUMN IF NOT EXISTS leads integer NOT NULL DEFAULT 0`,
  `CREATE UNIQUE INDEX IF NOT EXISTS wa_campaigns_old_uidx ON wa_campaigns (old_id)`,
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
export type WaMessage = { id: number; dir: "in" | "out"; sender: string; text: string; status: string; at: string | null; mediaId: string; mediaType: string; by: string };

const toChat = (r: Row): WaChat => ({
  phone: String(r.phone), name: String(r.name), botOn: r.bot_on === true, needsStaff: r.needs_staff === true, unread: Number(r.unread),
  lastText: String(r.last_text), lastAt: iso(r.last_at), lastInAt: iso(r.last_in_at), lastHumanAt: iso(r.last_human_at),
});

export async function listChats(): Promise<WaChat[]> {
  return (await rows(sql`SELECT * FROM wa_chats ORDER BY last_at DESC LIMIT 2000`)).map(toChat);
}

export async function getChat(phone: string): Promise<WaChat | null> {
  const [r] = await rows(sql`SELECT * FROM wa_chats WHERE phone = ${phone}`);
  return r ? toChat(r) : null;
}

export async function listMessages(phone: string, limit = 100): Promise<WaMessage[]> {
  const data = await rows(sql`SELECT * FROM (SELECT * FROM wa_log WHERE phone = ${phone} ORDER BY created_at DESC, id DESC LIMIT ${limit}) t ORDER BY created_at ASC, id ASC`);
  return data.map((r) => ({ id: Number(r.id), dir: r.dir === "in" ? "in" : "out", sender: String(r.sender), text: String(r.body), status: String(r.status), at: iso(r.created_at), mediaId: String(r.media_id ?? ""), mediaType: String(r.media_type ?? ""), by: String(r.by_name ?? "") }));
}

export async function history(phone: string): Promise<ChatTurn[]> {
  return (await listMessages(phone, 14)).map((m) => ({ dir: m.dir, text: m.text }));
}

/**
 * Saves one message and updates its chat. Returns false when this message was already saved
 * (providers send the same webhook again if we are slow), so it is never answered twice.
 */
export async function recordMessage(m: { phone: string; name?: string; waId: string | null; dir: "in" | "out"; sender: "customer" | "bot" | "staff" | "phone"; text: string; at?: string; mediaId?: string; mediaType?: string; by?: string }): Promise<boolean> {
  const at = m.at ?? new Date().toISOString();
  const ins = await rows(sql`INSERT INTO wa_log (phone, wa_id, dir, sender, body, created_at, media_id, media_type, by_name)
    VALUES (${m.phone}, ${m.waId}, ${m.dir}, ${m.sender}, ${m.text}, ${at}::timestamptz, ${m.mediaId ?? ""}, ${m.mediaType ?? ""}, ${m.by ?? ""}) ON CONFLICT (wa_id) DO NOTHING RETURNING id`);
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
      followups = CASE WHEN ${incoming} THEN 0 ELSE wa_chats.followups END,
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

export type BotSettings = { enabled: boolean; knowledge: string; followups: boolean; photos: boolean; brochure: string };

/** The bot is off until someone on the staff turns it on. */
export async function botSettings(): Promise<BotSettings> {
  const data = await rows(sql`SELECT key, value FROM wa_settings`);
  const map = new Map(data.map((r) => [String(r.key), String(r.value)]));
  const [file] = await rows(sql`SELECT name FROM wa_files WHERE key = 'brochure'`);
  return { enabled: map.get("bot_enabled") === "1", knowledge: map.get("knowledge") ?? "", followups: map.get("followups") === "1", photos: map.get("photos") === "1", brochure: file ? String(file.name) : "" };
}
export async function readSetting(key: "reminders" | "welcome"): Promise<string> {
  const [r] = await rows(sql`SELECT value FROM wa_settings WHERE key = ${key}`);
  return r ? String(r.value) : "";
}
export async function saveSetting(key: "bot_enabled" | "knowledge" | "sheet_seeded" | "followups" | "photos" | "reminders" | "welcome", value: string): Promise<void> {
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
  const data = await rows(sql`SELECT * FROM wa_leads ORDER BY created_at DESC LIMIT 5000`);
  return data.map((r) => ({ firstName: String(r.name), lastName: "", phone: String(r.phone), interest: String(r.interest), source: String(r.source), notes: String(r.notes), stage: String(r.stage), aiNote: String(r.ai_note), createdAt: iso(r.created_at) }));
}

export async function setLead(phone: string, patch: { stage?: string; note?: string }): Promise<void> {
  if (patch.stage) await rows(sql`UPDATE wa_leads SET stage = ${patch.stage} WHERE phone = ${phone}`);
  if (patch.note) await addLeadNote(phone, patch.note);
}

/** What the bot learned from the chat. A booking or callback request goes back to the "to call" list. */
export async function noteFromBot(phone: string, a: { name: string; concern: string; note: string; intent: string }): Promise<void> {
  const ten = phone.slice(-10);
  await rows(sql`UPDATE wa_leads SET
    name = CASE WHEN ${a.name} <> '' AND (name LIKE 'WhatsApp %' OR name LIKE 'Lead %') THEN ${a.name} ELSE name END,
    interest = CASE WHEN ${a.concern} <> '' THEN ${a.concern} ELSE interest END,
    ai_note = CASE WHEN ${a.note} <> '' THEN ${a.note} ELSE ai_note END,
    stage = CASE WHEN ${a.intent} IN ('booking', 'callback') THEN 'open' WHEN ${a.intent} = 'not_interested' THEN 'not_interested' ELSE stage END
    WHERE phone = ${ten}`);
}

/* ---------- quiet chats the bot may follow up ---------- */
export async function quietChats(): Promise<Array<WaChat & { followups: number; lastSender: string }>> {
  const data = await rows(sql`SELECT c.*, (SELECT CASE WHEN l.wa_id LIKE 'gx:%' OR l.body LIKE 'Bulk message sent%' THEN 'old' ELSE l.sender END
      FROM wa_log l WHERE l.phone = c.phone ORDER BY l.created_at DESC, l.id DESC LIMIT 1) AS last_sender
    FROM wa_chats c WHERE c.last_in_at > now() - interval '24 hours' AND c.followups < 2 AND c.bot_on AND NOT c.needs_staff
      AND NOT EXISTS (SELECT 1 FROM wa_optout o WHERE o.phone = right(c.phone, 10)) LIMIT 200`);
  return data.map((r) => ({ ...toChat(r), followups: Number(r.followups), lastSender: String(r.last_sender ?? "") }));
}
/** Claims the follow-up before it is sent, so two runs cannot send it twice. */
export async function claimFollowUp(phone: string, sent: number): Promise<boolean> {
  return (await rows(sql`UPDATE wa_chats SET followups = followups + 1 WHERE phone = ${phone} AND followups = ${sent} RETURNING phone`)).length > 0;
}

/* ---------- brochure ---------- */
/* pictures staff put on new offer messages; WhatsApp fetches them from us with every send */
export async function savePicture(template: string, type: string, data: Buffer): Promise<void> {
  await rows(sql`INSERT INTO wa_files (key, name, data) VALUES (${"picture:" + template}, ${type}, ${data}) ON CONFLICT (key) DO UPDATE SET name = EXCLUDED.name, data = EXCLUDED.data`);
}
export async function readPicture(template: string): Promise<{ type: string; data: Buffer } | null> {
  const [r] = await rows(sql`SELECT name, data FROM wa_files WHERE key = ${"picture:" + template}`);
  return r ? { type: String(r.name), data: r.data as Buffer } : null;
}

export async function saveBrochure(name: string, data: Buffer): Promise<void> {
  await rows(sql`INSERT INTO wa_files (key, name, data) VALUES ('brochure', ${name}, ${data}) ON CONFLICT (key) DO UPDATE SET name = EXCLUDED.name, data = EXCLUDED.data`);
}
export async function readBrochure(): Promise<{ name: string; data: Buffer } | null> {
  const [r] = await rows(sql`SELECT name, data FROM wa_files WHERE key = 'brochure'`);
  return r ? { name: String(r.name), data: r.data as Buffer } : null;
}
export async function alreadySent(phone: string, text: string): Promise<boolean> {
  return (await rows(sql`SELECT 1 AS x FROM wa_log WHERE phone = ${phone} AND body = ${text} LIMIT 1`)).length > 0;
}

/* ---------- bulk messages ---------- */
/** People in these stages who may be sent a marketing message: not opted out, not messaged in bulk this week. */
export async function campaignAudience(stages: string[], limit: number): Promise<Array<{ phone: string; name: string }>> {
  if (!stages.length) return [];
  const data = await rows(sql`SELECT l.phone, l.name FROM wa_leads l WHERE l.stage IN (${sql.join(stages.map((s) => sql`${s}`), sql`, `)})
    AND NOT EXISTS (SELECT 1 FROM wa_optout o WHERE o.phone = l.phone)
    AND NOT EXISTS (SELECT 1 FROM wa_campaign_sends s WHERE s.phone = l.phone AND s.created_at > now() - interval '7 days')
    ORDER BY l.created_at DESC LIMIT ${limit}`);
  return data.map((r) => ({ phone: String(r.phone), name: String(r.name) }));
}
export async function createCampaign(name: string, template: string, total: number, body = "", pictureLink = ""): Promise<number> {
  const [r] = await rows(sql`INSERT INTO wa_campaigns (name, template, total, body, picture_link) VALUES (${name}, ${template}, ${total}, ${body}, ${pictureLink}) RETURNING id`);
  return Number(r.id);
}

export type OldCampaign = { oldId: string; name: string; body: string; sentAt: string; total: number; delivered: number; read: number; cost: number; leads: number };
/** A campaign sent from the earlier service, kept for reading. Returns false if it is already here. */
export async function addOldCampaign(c: OldCampaign, picture: { type: string; data: Buffer } | null): Promise<boolean> {
  const r = await rows(sql`INSERT INTO wa_campaigns (name, template, total, sent, body, old_id, old_delivered, old_read, cost, leads, picture, picture_type, created_at)
    VALUES (${c.name}, '', ${c.total}, ${c.delivered}, ${c.body}, ${c.oldId}, ${c.delivered}, ${c.read}, ${c.cost}, ${c.leads}, ${picture?.data ?? null}, ${picture?.type ?? ""}, ${c.sentAt}::timestamptz)
    ON CONFLICT (old_id) DO NOTHING RETURNING id`);
  return r.length > 0;
}
export async function oldCampaignIds(): Promise<string[]> {
  return (await rows(sql`SELECT old_id FROM wa_campaigns WHERE old_id IS NOT NULL`)).map((r) => String(r.old_id));
}
export async function campaignPicture(id: number): Promise<{ type: string; data: Buffer } | null> {
  const [r] = await rows(sql`SELECT picture, picture_type FROM wa_campaigns WHERE id = ${id} AND picture IS NOT NULL`);
  return r ? { type: String(r.picture_type), data: r.picture as Buffer } : null;
}
export async function claimCampaignSend(id: number, phone: string): Promise<boolean> {
  return (await rows(sql`INSERT INTO wa_campaign_sends (campaign_id, phone) VALUES (${id}, ${phone}) ON CONFLICT DO NOTHING RETURNING phone`)).length > 0;
}
export async function campaignResult(id: number, phone: string, waId: string | null): Promise<void> {
  if (waId) {
    await rows(sql`UPDATE wa_campaign_sends SET wa_id = ${waId} WHERE campaign_id = ${id} AND phone = ${phone}`);
    await rows(sql`UPDATE wa_campaigns SET sent = sent + 1 WHERE id = ${id}`);
  } else await rows(sql`UPDATE wa_campaigns SET failed = failed + 1 WHERE id = ${id}`);
}
export async function listCampaigns() {
  // the picture itself is left out: it is fetched one at a time
  const data = await rows(sql`SELECT c.id, c.name, c.template, c.total, c.sent, c.failed, c.created_at, c.body, c.picture_link, c.picture_type, c.old_id, c.old_delivered, c.old_read, c.cost, c.leads,
      (SELECT count(*)::int FROM wa_campaign_sends s JOIN wa_log l ON l.wa_id = s.wa_id WHERE s.campaign_id = c.id AND l.status IN ('delivered','read')) AS delivered,
      (SELECT count(*)::int FROM wa_campaign_sends s JOIN wa_log l ON l.wa_id = s.wa_id WHERE s.campaign_id = c.id AND l.status = 'read') AS seen
    FROM wa_campaigns c ORDER BY c.created_at DESC, c.id DESC LIMIT 200`);
  return data.map((r) => {
    const old = r.old_id !== null && r.old_id !== undefined;
    const type = String(r.picture_type ?? "");
    return {
      id: Number(r.id), name: String(r.name), template: String(r.template), total: Number(r.total), sent: Number(r.sent), failed: Number(r.failed),
      delivered: Number(old ? r.old_delivered : r.delivered), read: Number(old ? r.old_read : r.seen), at: iso(r.created_at),
      body: String(r.body ?? ""), old, cost: Number(r.cost ?? 0), leads: Number(r.leads ?? 0),
      picture: type ? `/api/whatsapp/campaigns/picture?id=${Number(r.id)}` : String(r.picture_link ?? ""), video: type.startsWith("video/") || /[?&]kind=video\b|\.mp4($|\?)/i.test(String(r.picture_link ?? "")),
    };
  });
}

/* ---------- bringing the old history across ---------- */
export type ImportLead = { phone: string; name: string; interest: string; source: string; stage: string; aiNote: string; createdAt: string };
export type ImportMessage = { phone: string; name: string; waId: string; dir: "in" | "out"; sender: string; text: string; at: string };

export async function importLeads(list: ImportLead[]): Promise<number> {
  let added = 0;
  for (const l of list) {
    const r = await rows(sql`INSERT INTO wa_leads (phone, name, interest, source, stage, ai_note, created_at)
      VALUES (${l.phone}, ${l.name}, ${l.interest}, ${l.source}, ${l.stage}, ${l.aiNote}, ${l.createdAt}::timestamptz)
      ON CONFLICT (phone) DO UPDATE SET stage = EXCLUDED.stage, ai_note = CASE WHEN wa_leads.ai_note = '' THEN EXCLUDED.ai_note ELSE wa_leads.ai_note END
      RETURNING (xmax = 0) AS fresh`);
    if (r[0]?.fresh === true) added++;
  }
  return added;
}

/** Old messages are filed as history: they never make the bot reply, stay quiet, or count as unread. */
export async function importMessages(list: ImportMessage[]): Promise<number> {
  if (!list.length) return 0;
  await ensure();
  const values = sql.join(list.map((m) => sql`(${m.phone}, ${m.waId}, ${m.dir}, ${m.sender}, ${m.text}, ${m.at}::timestamptz)`), sql`, `);
  const ins = await rows(sql`INSERT INTO wa_log (phone, wa_id, dir, sender, body, created_at) VALUES ${values} ON CONFLICT (wa_id) DO NOTHING RETURNING phone`);
  const byPhone = new Map<string, ImportMessage[]>();
  for (const m of list) byPhone.set(m.phone, [...(byPhone.get(m.phone) ?? []), m]);
  for (const [phone, ms] of byPhone) {
    const sorted = [...ms].sort((a, b) => a.at.localeCompare(b.at));
    const last = sorted[sorted.length - 1];
    const lastIn = [...sorted].reverse().find((m) => m.dir === "in")?.at ?? null;
    await rows(sql`INSERT INTO wa_chats (phone, name, last_text, last_at, last_in_at) VALUES (${phone}, ${last.name}, ${last.text.slice(0, 200)}, ${last.at}::timestamptz, ${lastIn}::timestamptz)
      ON CONFLICT (phone) DO UPDATE SET
        name = CASE WHEN wa_chats.name = '' THEN EXCLUDED.name ELSE wa_chats.name END,
        last_text = CASE WHEN EXCLUDED.last_at > wa_chats.last_at THEN EXCLUDED.last_text ELSE wa_chats.last_text END,
        last_at = GREATEST(wa_chats.last_at, EXCLUDED.last_at),
        last_in_at = GREATEST(wa_chats.last_in_at, EXCLUDED.last_in_at)`);
  }
  return ins.length;
}

/** A new person who messages the number appears in the test list. */
export async function ensureLead(m: WaIncoming): Promise<boolean> {
  const ten = m.phone.slice(-10);
  if (ten.length !== 10) return false;
  return addLead({ phone: ten, name: m.name || "WhatsApp " + ten.slice(-4), interest: "", source: "WhatsApp", notes: "", createdAt: m.at });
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
