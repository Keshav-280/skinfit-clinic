/**
 * Reminders for the care steps a doctor puts on a patient's calendar before and after a treatment.
 * Pure rules, so they can be tested without a database. The wording is plain: it repeats the
 * doctor's own title and never adds advice.
 */

export type CareEvent = {
  id: string;
  patientId: string;
  title: string;
  kind: string;
  /** Calendar day as YYYY-MM-DD. */
  ymd: string;
  /** Clinic time of day as HH:mm, or null for an all-day step. */
  hm: string | null;
};

/** A step with no time of day is treated as starting at this hour. */
const ALL_DAY_START = "09:00";
const HOURS_AHEAD = 24;
/** Still worth sending shortly after the start, e.g. if the schedule was down for a while. */
const HOURS_LATE = 6;

const wallMs = (ymd: string, hm: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  const [h, min] = hm.split(":").map(Number);
  return Date.UTC(y!, m! - 1, d!, h!, min!);
};

/** Steps whose reminder is due now. `nowYmd` and `nowHm` are the clinic's wall clock. */
export function dueCareReminders(events: CareEvent[], nowYmd: string, nowHm: string): CareEvent[] {
  const now = wallMs(nowYmd, nowHm);
  return events.filter((e) => {
    if (e.kind !== "pre_treatment" && e.kind !== "post_treatment") return false;
    const hoursToStart = (wallMs(e.ymd, e.hm ?? ALL_DAY_START) - now) / 36e5;
    return hoursToStart <= HOURS_AHEAD && hoursToStart >= -HOURS_LATE;
  });
}

export function careReminderText(e: Pick<CareEvent, "title" | "kind" | "ymd" | "hm">): string {
  const [y, m, d] = e.ymd.split("-").map(Number);
  const day = new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const when = e.hm ? `${day} at ${e.hm}` : day;
  const lead =
    e.kind === "pre_treatment"
      ? "Reminder from SkinFit Wellness: a step before your treatment is coming up"
      : "Reminder from SkinFit Wellness: a step after your treatment is coming up";
  return `${lead}: ${e.title.trim()} (${when}). Please follow the instructions your doctor gave you. If you have any questions, message us here or call the clinic.`;
}
