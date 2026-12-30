import type { BotBooking } from "@/src/lib/wa/core";

/** Whether a time the bot collected can go into the calendar. Pure, so it can be tested. */
export const VISIT_MINUTES = 30;
const OPEN = 10 * 60;
const CLOSE = 20 * 60;
const minutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Start and end as stored times, or why not. Dates and times are Indian time. */
export function bookingTimes(b: BotBooking, now: Date): { start: string; end: string } | "past" | "closed" | "far" {
  const at = Date.parse(`${b.date}T${b.time}:00+05:30`);
  if (!Number.isFinite(at) || at < now.getTime() + 30 * 60000) return "past";
  if (at > now.getTime() + 60 * 86400000) return "far";
  const m = minutes(b.time);
  if (m < OPEN || m + VISIT_MINUTES > CLOSE) return "closed";
  return { start: new Date(at).toISOString(), end: new Date(at + VISIT_MINUTES * 60000).toISOString() };
}

export type StaffHours = { hours?: Record<string, { on?: boolean; from?: string; to?: string }>; leaves?: Array<{ from?: string; to?: string }> };
export type Busy = { start?: string; end?: string; status?: string };

/** Free means: not on holiday, inside their working hours, and no other visit overlaps (as in the calendar). */
export function staffFree(staff: StaffHours, b: BotBooking, t: { start: string; end: string }, theirs: Busy[]): boolean {
  if ((staff.leaves ?? []).some((l) => l.from && b.date >= l.from && b.date <= (l.to || l.from))) return false;
  if (staff.hours) {
    const day = staff.hours[String(new Date(b.date + "T00:00:00Z").getUTCDay())];
    if (!day?.on || minutes(b.time) < minutes(day.from ?? "00:00") || minutes(b.time) + VISIT_MINUTES > minutes(day.to ?? "24:00")) return false;
  }
  const from = Date.parse(t.start), to = Date.parse(t.end);
  return !theirs.some((a) => {
    if (a.status === "cancelled" || a.status === "no-show" || !a.start) return false;
    const s = Date.parse(a.start);
    return s < to && Date.parse(a.end || a.start) > from;
  });
}

/** "Wed, 6 Jan at 5:00 PM" in Indian time. */
export function sayWhen(start: string): string {
  const at = new Date(start);
  const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" }).format(at);
  const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(at).toUpperCase();
  return `${date} at ${time}`;
}
