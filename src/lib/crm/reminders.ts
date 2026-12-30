import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/src/db";
import { dueReminder, reminderSettings, reminderValues, type ReminderSettings } from "@/src/lib/crm/reminderRules";
import { ensureCrmSchema } from "@/src/lib/crm/schema";
import { sendTemplate, waConnected } from "@/src/lib/wa/send";
import { optedOut, readSetting, recordMessage, saveSetting } from "@/src/lib/wa/store";

/** WhatsApp reminders for appointments in the Kaiceo calendar. Off until staff switch them on. */

let ready: Promise<unknown> | null = null;
const ensureLog = () =>
  (ready ??= db.execute(sql`CREATE TABLE IF NOT EXISTS wa_reminders (
    appointment_id text NOT NULL, kind text NOT NULL, start text NOT NULL, name text NOT NULL, phone text NOT NULL,
    error text, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (appointment_id, kind, start))`).catch((e) => {
    ready = null;
    throw e;
  }));

export async function getReminderSettings(): Promise<ReminderSettings> {
  try {
    return reminderSettings(JSON.parse((await readSetting("reminders")) || "null"));
  } catch {
    return reminderSettings(null);
  }
}

export async function saveReminderSettings(input: unknown): Promise<ReminderSettings> {
  const s = reminderSettings(input);
  await saveSetting("reminders", JSON.stringify(s));
  return s;
}

export async function recentReminders() {
  await ensureLog();
  const res = await db.execute(sql`SELECT kind, start, name, error, created_at FROM wa_reminders ORDER BY created_at DESC LIMIT 30`);
  return (res.rows as Record<string, unknown>[]).map((r) => ({ kind: String(r.kind), start: String(r.start), name: String(r.name), error: r.error ? String(r.error) : "", at: new Date(String(r.created_at)).toISOString() }));
}

/** Run every few minutes by the server. A reminder is claimed before it is sent, so it can never go twice. */
export async function runReminders(now = new Date()): Promise<{ sent: number; failed: number }> {
  const s = await getReminderSettings();
  const done = { sent: 0, failed: 0 };
  if ((!s.on24 && !s.on30) || !waConnected()) return done;
  await ensureCrmSchema();
  await ensureLog();
  // a day of margin, because the text of a time with +05:30 does not sort like the same moment in UTC
  const from = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
  const res = await db.execute(sql`
    SELECT a.id, a.data->>'start' AS start, a.data->>'status' AS status, p.data->>'phone' AS phone,
      trim(concat_ws(' ', p.data->>'firstName', p.data->>'lastName')) AS name
    FROM crm_records a
    JOIN crm_records p ON p.deleted = false AND (
      (p.collection = 'clients' AND p.id = a.data->>'clientId') OR
      (p.collection = 'leads' AND p.id = a.data->>'leadId' AND coalesce(a.data->>'clientId', '') = ''))
    WHERE a.collection = 'appointments' AND a.deleted = false AND a.data->>'start' >= ${from}`);
  for (const r of res.rows as Record<string, unknown>[]) {
    const start = String(r.start);
    const kind = dueReminder(start, String(r.status), now);
    if (!kind || !(kind === "24h" ? s.on24 : s.on30)) continue;
    const ten = String(r.phone ?? "").replace(/\D/g, "").slice(-10);
    const name = String(r.name ?? "");
    if (ten.length !== 10 || (await optedOut(ten))) continue;
    const claim = await db.execute(sql`INSERT INTO wa_reminders (appointment_id, kind, start, name, phone)
      VALUES (${String(r.id)}, ${kind}, ${start}, ${name}, ${ten}) ON CONFLICT DO NOTHING RETURNING kind`);
    if (!claim.rows.length) continue;
    const values = reminderValues(name, start, s);
    const sent = await sendTemplate("91" + ten, kind === "24h" ? s.template24 : s.template30, "en", values);
    if (sent.ok) {
      done.sent++;
      await recordMessage({ phone: "91" + ten, name, waId: sent.messageId, dir: "out", sender: "bot", text: `Reminder sent: appointment on ${values[2]} at ${values[3]}` });
    } else {
      done.failed++;
      console.error("[wa reminder]", sent.detail);
      await db.execute(sql`UPDATE wa_reminders SET error = ${sent.detail.slice(0, 200)} WHERE appointment_id = ${String(r.id)} AND kind = ${kind} AND start = ${start}`);
    }
  }
  return done;
}
