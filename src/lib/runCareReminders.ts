import { and, eq, inArray } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { db } from "@/src/db";
import { scheduleEvents } from "@/src/db/schema";
import { careReminderText, dueCareReminders, type CareEvent } from "@/src/lib/careReminders";
import { sendClinicSupportMessage } from "@/src/lib/clinicSupportChat";
import { utcInstantToClinicWallYmdHm } from "@/src/lib/clinicSlotUtcInstant";

let ready: Promise<void> | null = null;

/** Remembers which steps were already reminded, so each is sent once. Safe to run repeatedly. */
function ensureCareReminderTable(): Promise<void> {
  ready ??= (async () => {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS care_reminders_sent (
      event_id uuid PRIMARY KEY REFERENCES schedule_events(id) ON DELETE CASCADE,
      sent_at timestamptz NOT NULL DEFAULT now()
    )`);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

/**
 * Sends a Clinic Support message for each doctor-added care step starting within a day, once.
 * Called by the same schedule that sends appointment reminders.
 */
export async function runCareReminders(): Promise<{ sent: number; errors: number }> {
  await ensureCareReminderTable();
  const { ymd, hm } = utcInstantToClinicWallYmdHm(new Date());

  const rows = await db
    .select({
      id: scheduleEvents.id,
      patientId: scheduleEvents.userId,
      title: scheduleEvents.title,
      kind: scheduleEvents.eventKind,
      date: scheduleEvents.eventDate,
      hm: scheduleEvents.eventTimeHm,
    })
    .from(scheduleEvents)
    .where(
      and(
        inArray(scheduleEvents.eventKind, ["pre_treatment", "post_treatment"]),
        eq(scheduleEvents.completed, false)
      )
    );

  const events: CareEvent[] = rows.map((r) => ({
    id: r.id,
    patientId: r.patientId,
    title: r.title,
    kind: r.kind,
    ymd: r.date.toISOString().slice(0, 10),
    hm: r.hm,
  }));

  let sent = 0;
  let errors = 0;
  for (const event of dueCareReminders(events, ymd, hm)) {
    // Claim first, so two overlapping runs cannot both send it.
    const claimed = await db.execute(
      sql`INSERT INTO care_reminders_sent (event_id) VALUES (${event.id}) ON CONFLICT DO NOTHING RETURNING event_id`
    );
    if (claimed.rows.length === 0) continue;
    try {
      await sendClinicSupportMessage({
        patientId: event.patientId,
        text: careReminderText(event),
        notificationType: "appointment.reminder",
      });
      sent += 1;
    } catch (e) {
      console.error("runCareReminders failed", event.id, e);
      errors += 1;
      // Let the next run try again.
      await db.execute(sql`DELETE FROM care_reminders_sent WHERE event_id = ${event.id}`).catch(() => undefined);
    }
  }
  return { sent, errors };
}
