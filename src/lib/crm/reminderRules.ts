/** When an appointment reminder is due and what goes into its blanks. Pure, so it can be tested. */
export type ReminderKind = "24h" | "30m";
export type ReminderSettings = { on24: boolean; on30: boolean; template24: string; template30: string; orgName: string; address: string; phone: string };

export const REMINDER_DEFAULTS: ReminderSettings = {
  on24: false,
  on30: false,
  template24: "booking_reminder_journey_setup_1_27nov2026_042107",
  template30: "booking_reminder_journey_setup_2_27nov2026_042107",
  orgName: "SkinFit Wellness Clinic",
  address: "3rd Floor, 534/A, 7th Cross Rd, Koramangala 3rd Block, Bengaluru 560034",
  phone: "+91 91879 67633",
};

/** Saved settings laid over the defaults. Anything odd is ignored, so a bad value never switches sending on. */
export function reminderSettings(saved: unknown): ReminderSettings {
  const s = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const text = (v: unknown, d: string, max: number) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : d);
  const name = (v: unknown, d: string) => (typeof v === "string" && /^[a-z0-9_]{1,200}$/.test(v.trim()) ? v.trim() : d);
  return {
    on24: s.on24 === true,
    on30: s.on30 === true,
    template24: name(s.template24, REMINDER_DEFAULTS.template24),
    template30: name(s.template30, REMINDER_DEFAULTS.template30),
    orgName: text(s.orgName, REMINDER_DEFAULTS.orgName, 80),
    address: text(s.address, REMINDER_DEFAULTS.address, 200),
    phone: text(s.phone, REMINDER_DEFAULTS.phone, 30),
  };
}

/**
 * The reminder due for an appointment right now, or null. The 24 hour one goes between 24 and 23 hours
 * before (an appointment booked later than that gets none), the 30 minute one between 30 and 5 minutes before.
 */
export function dueReminder(start: string, status: string, now: Date): ReminderKind | null {
  if (status !== "scheduled" && status !== "confirmed") return null;
  const minutes = (Date.parse(start) - now.getTime()) / 60000;
  if (minutes > 23 * 60 && minutes <= 24 * 60) return "24h";
  if (minutes > 5 && minutes <= 30) return "30m";
  return null;
}

/** The six blanks of the clinic's approved reminder templates, in order. */
export function reminderValues(name: string, start: string, s: ReminderSettings): string[] {
  const at = new Date(start);
  const first = name.trim().split(/\s+/)[0] || "there";
  const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" }).format(at);
  const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(at).toUpperCase();
  return [first.slice(0, 40), s.orgName, date, time, s.address, s.phone];
}
