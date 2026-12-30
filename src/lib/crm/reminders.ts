import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/src/db";
import { bookingEvent, dueReminders, reminderMinutes, reminderSettings, reminderValues, type ApptState, type EventKind, type ReminderSettings } from "@/src/lib/crm/reminderRules";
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
  if (!s.reminders.some((r) => r.on) || !waConnected()) return done;
  await ensureCrmSchema();
  await ensureLog();
  // a day of margin, because the text of a time with +05:30 does not sort like the same moment in UTC
  const from = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
  const res = await db.execute(sql`
    SELECT a.id, a.data->>'start' AS start, a.data->>'status' AS status, p.data->>'phone' AS phone,
      trim(concat_ws(' ', p.data->>'firstName', p.data->>'lastName')) AS name, a.data->>'clinic' AS clinic
    FROM crm_records a
    JOIN crm_records p ON p.deleted = false AND (
      (p.collection = 'clients' AND p.id = a.data->>'clientId') OR
      (p.collection = 'leads' AND p.id = a.data->>'leadId' AND coalesce(a.data->>'clientId', '') = ''))
    WHERE a.collection = 'appointments' AND a.deleted = false AND a.data->>'start' >= ${from}`);
  for (const r of res.rows as Record<string, unknown>[]) {
    const start = String(r.start);
    for (const rem of dueReminders(start, String(r.status), now, s.reminders)) {
      const ten = String(r.phone ?? "").replace(/\D/g, "").slice(-10);
      const name = String(r.name ?? "");
      if (ten.length !== 10 || (await optedOut(ten))) continue;
      const kind = "r" + reminderMinutes(rem);
      const claim = await db.execute(sql`INSERT INTO wa_reminders (appointment_id, kind, start, name, phone)
        VALUES (${String(r.id)}, ${kind}, ${start}, ${name}, ${ten}) ON CONFLICT DO NOTHING RETURNING kind`);
      if (!claim.rows.length) continue;
      const sent = await sendTemplate("91" + ten, rem.template, rem.language, reminderValues(name, start, s, rem.blanks, String(r.clinic ?? "")));
      const [date, time] = reminderValues(name, start, s, ["date", "time"]);
      if (sent.ok) {
        done.sent++;
        await recordMessage({ phone: "91" + ten, name, waId: sent.messageId, dir: "out", sender: "bot", text: `Reminder sent: appointment on ${date} at ${time}` });
      } else {
        done.failed++;
        console.error("[wa reminder]", sent.detail);
        await db.execute(sql`UPDATE wa_reminders SET error = ${sent.detail.slice(0, 200)} WHERE appointment_id = ${String(r.id)} AND kind = ${kind} AND start = ${start}`);
      }
    }
  }
  return done;
}

/** What the appointments looked like before a save, so a change can be told from an edit of the notes. */
export async function appointmentsBefore(ids: string[]): Promise<Map<string, ApptState>> {
  if (!ids.length) return new Map();
  await ensureCrmSchema();
  const res = await db.execute(sql`SELECT id, data->>'start' AS start, data->>'status' AS status FROM crm_records
    WHERE collection = 'appointments' AND deleted = false AND id IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
  return new Map((res.rows as Record<string, unknown>[]).map((r) => [String(r.id), { start: String(r.start), status: String(r.status) }]));
}

const EVENT_TEXT: Record<EventKind, string> = { added: "Booking confirmation", moved: "New time", cancelled: "Cancellation", noshow: "Missed visit" };

/** Sends the confirmation, new time, cancellation or missed visit message after staff saved appointments. */
export async function bookingMessages(before: Map<string, ApptState>, saved: Array<{ id: string; data: Record<string, unknown> }>, now = new Date()): Promise<number> {
  const events = saved.flatMap((a) => {
    const start = String(a.data.start ?? "");
    const kind = bookingEvent(before.get(a.id), { start, status: String(a.data.status ?? "") }, now);
    return kind ? [{ ...a, kind, start }] : [];
  });
  // many at once means appointments are being loaded from a file, not booked at the desk
  if (!events.length || events.length > 5 || !waConnected()) return 0;
  const s = await getReminderSettings();
  await ensureLog();
  let count = 0;
  for (const e of events) {
    const m = s.events[e.kind];
    if (!m.on) continue;
    const clientId = String(e.data.clientId ?? ""), leadId = String(e.data.leadId ?? "");
    const [p] = (await db.execute(sql`SELECT data->>'phone' AS phone, trim(concat_ws(' ', data->>'firstName', data->>'lastName')) AS name
      FROM crm_records WHERE deleted = false AND collection = ${clientId ? "clients" : "leads"} AND id = ${clientId || leadId}`)).rows as Record<string, unknown>[];
    const ten = String(p?.phone ?? "").replace(/\D/g, "").slice(-10);
    if (ten.length !== 10 || (await optedOut(ten))) continue;
    const name = String(p?.name ?? "");
    const sent = await sendTemplate("91" + ten, m.template, m.language, reminderValues(name, e.start, s, m.blanks, String(e.data.clinic ?? "")));
    const [date, time] = reminderValues(name, e.start, s, ["date", "time"]);
    await db.execute(sql`INSERT INTO wa_reminders (appointment_id, kind, start, name, phone, error)
      VALUES (${e.id}, ${e.kind + ":" + now.getTime()}, ${e.start}, ${name}, ${ten}, ${sent.ok ? null : sent.detail.slice(0, 200)}) ON CONFLICT DO NOTHING`);
    if (sent.ok) {
      count++;
      await recordMessage({ phone: "91" + ten, name, waId: sent.messageId, dir: "out", sender: "bot", text: `${EVENT_TEXT[e.kind]} sent: ${date} at ${time}` });
    } else console.error("[wa booking message]", sent.detail);
  }
  return count;
}
