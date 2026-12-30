/** Which appointment message is due and what goes into its blanks. Pure, so it can be tested. */
export type EventKind = "added" | "moved" | "cancelled" | "noshow";
export const EVENT_KINDS: EventKind[] = ["added", "moved", "cancelled", "noshow"];
export const BLANKS = ["name", "clinic", "date", "time", "address", "phone"] as const;
export type Blank = (typeof BLANKS)[number];

/** An approved WhatsApp template: its registered name, what each blank holds, and its wording with {name} and so on. */
export type Message = { template: string; language: string; blanks: Blank[]; text: string };
export type Reminder = Message & { id: string; on: boolean; amount: number; unit: "minutes" | "hours" | "days" };
export type ReminderSettings = {
  reminders: Reminder[];
  events: Record<EventKind, Message & { on: boolean }>;
  botBooking: boolean;
  botStaffId: string;
  orgName: string;
  address: string;
  phone: string;
};

export const RICHMOND_ADDRESS = "5, Richmond Rd, Shanthala Nagar, Ashok Nagar, Bengaluru 560025";
export const MAX_REMINDERS = 6;
const SIX: Blank[] = ["name", "clinic", "date", "time", "address", "phone"];
const FIVE: Blank[] = ["name", "clinic", "date", "time", "phone"];
const message = (template: string, blanks: Blank[], text: string): Message => ({ template, language: "en", blanks, text });

const DAY_BEFORE = message("booking_reminder_journey_setup_1_27nov2026_042107", SIX,
  "Hi {name}, your appointment at {clinic} is coming up.\n\nStatus: Coming up 🗓️\nDate: {date}\nTime: {time}\nLocation: {address}\n\nCall {phone} if you need directions.");
const SOON = message("booking_reminder_journey_setup_2_27nov2026_042107", SIX,
  "Hi {name}, your appointment at {clinic} is starting soon.\n\nStatus: Starting soon 📍\nDate: {date}\nTime: {time}\nLocation: {address}\n\nIf you need help finding us, call {phone} for directions.");
const EVENT_DEFAULTS: Record<EventKind, Message> = {
  added: message("booking_added_journey_setup_1_27nov2026_042053", SIX,
    "Hi {name}, you're all set for your appointment with {clinic}!\n\nStatus: Confirmed ✅\nDate: {date}\nTime: {time}\nLocation: {address}\n\nCall {phone} if you need directions. Phir milte hain!"),
  moved: message("booking_rescheduled_journey_setup_1_27nov2026_042101", SIX,
    "Hi {name}, here are the new details for your {clinic} appointment.\n\nStatus: Rescheduled 🗓️\nDate: {date}\nTime: {time}\nLocation: {address}\n\nIf the new time doesn't work for you, just reply here or call {phone} and we'll help."),
  cancelled: message("booking_cancelled_journey_setup_1_27nov2026_042056", FIVE,
    "Hi {name}, your appointment with {clinic} has been cancelled.\n\nStatus: Cancelled\nDate: {date}\nTime: {time}\n\nIf you have a question about the cancellation, please reply here or call {phone} for help."),
  noshow: message("booking_no_show_journey_setup_1_27nov2026_042111", FIVE,
    "Hi {name}, it looks like your {clinic} appointment didn't go ahead as planned.\n\nStatus: Missed\nDate: {date}\nTime: {time}\n\nIf something came up or you'd like to reschedule this appointment, just reply here or call {phone} and we'll help."),
};

export const REMINDER_DEFAULTS: ReminderSettings = {
  reminders: [
    { id: "day", on: false, amount: 24, unit: "hours", ...DAY_BEFORE },
    { id: "soon", on: false, amount: 30, unit: "minutes", ...SOON },
  ],
  events: {
    added: { on: false, ...EVENT_DEFAULTS.added },
    moved: { on: false, ...EVENT_DEFAULTS.moved },
    cancelled: { on: false, ...EVENT_DEFAULTS.cancelled },
    noshow: { on: false, ...EVENT_DEFAULTS.noshow },
  },
  botBooking: false,
  botStaffId: "",
  orgName: "SkinFit Wellness",
  address: "3rd Floor, 534/A, 7th Cross Rd, Koramangala 3rd Block, Bengaluru 560034",
  phone: "+91 91879 67633",
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});

export const reminderMinutes = (r: { amount: number; unit: string }) => r.amount * (r.unit === "days" ? 1440 : r.unit === "hours" ? 60 : 1);

function cleanMessage(v: unknown, fallback: Message): Message {
  const m = obj(v);
  const blanks = Array.isArray(m.blanks) && m.blanks.length <= 10 && m.blanks.every((b) => (BLANKS as readonly unknown[]).includes(b)) ? (m.blanks as Blank[]) : null;
  if (typeof m.template !== "string" || !/^[a-z0-9_]{1,200}$/.test(m.template) || !blanks) return { template: fallback.template, language: fallback.language, blanks: fallback.blanks, text: fallback.text };
  const language = typeof m.language === "string" && /^[a-z]{2}(_[A-Z]{2})?$/.test(m.language) ? m.language : "en";
  return { template: m.template, language, blanks, text: typeof m.text === "string" ? m.text.slice(0, 1100) : "" };
}

/** Saved settings laid over the defaults. Anything odd is ignored, so a bad value never switches sending on. */
export function reminderSettings(saved: unknown): ReminderSettings {
  const s = obj(saved);
  // settings saved by the first version had two fixed reminders
  const list: unknown[] = Array.isArray(s.reminders)
    ? s.reminders
    : [{ ...REMINDER_DEFAULTS.reminders[0], on: s.on24 === true }, { ...REMINDER_DEFAULTS.reminders[1], on: s.on30 === true }];
  const seen = new Set<number>();
  const reminders: Reminder[] = [];
  for (const raw of list.slice(0, 20)) {
    const r = obj(raw);
    const unit = r.unit === "days" || r.unit === "minutes" ? r.unit : "hours";
    const amount = Math.floor(Number(r.amount));
    const minutes = reminderMinutes({ amount, unit });
    // the server looks every five minutes, so anything closer than ten is not offered
    if (!(minutes >= 10 && minutes <= 14 * 1440) || seen.has(minutes) || reminders.length >= MAX_REMINDERS) continue;
    seen.add(minutes);
    const id = typeof r.id === "string" && /^[a-z0-9_-]{1,40}$/i.test(r.id) ? r.id : "r" + minutes;
    reminders.push({ id, on: r.on === true, amount, unit, ...cleanMessage(r, minutes >= 120 ? DAY_BEFORE : SOON) });
  }
  const events = obj(s.events);
  const event = (k: EventKind) => ({ on: obj(events[k]).on === true, ...cleanMessage(events[k], EVENT_DEFAULTS[k]) });
  return {
    reminders,
    events: { added: event("added"), moved: event("moved"), cancelled: event("cancelled"), noshow: event("noshow") },
    botBooking: s.botBooking === true,
    botStaffId: typeof s.botStaffId === "string" ? s.botStaffId.slice(0, 80) : "",
    orgName: REMINDER_DEFAULTS.orgName, // always the same name, so it is not a setting
    address: typeof s.address === "string" && s.address.trim() ? s.address.replace(/\s+/g, " ").trim().slice(0, 200) : REMINDER_DEFAULTS.address,
    phone: REMINDER_DEFAULTS.phone, // the clinic number, also fixed
  };
}

/**
 * The reminders due for an appointment right now. One goes when its time before the visit has arrived, for up
 * to an hour (less for short ones); an appointment booked later than that does not get it.
 */
export function dueReminders(start: string, status: string, now: Date, reminders: Reminder[]): Reminder[] {
  if (status !== "scheduled" && status !== "confirmed") return [];
  const minutes = (Date.parse(start) - now.getTime()) / 60000;
  return reminders.filter((r) => {
    const lead = reminderMinutes(r);
    return r.on && minutes <= lead && minutes > lead - Math.min(60, lead / 2);
  });
}

export type ApptState = { start: string; status: string } | undefined;

/** The message a change to an appointment calls for, or null. Only about visits that are still ahead, or just missed. */
export function bookingEvent(before: ApptState, after: { start: string; status: string }, now: Date): EventKind | null {
  const live = (s: string) => s === "scheduled" || s === "confirmed";
  const at = Date.parse(after.start);
  const ahead = at > now.getTime();
  if (live(after.status)) {
    if (!ahead) return null;
    if (!before || before.status === "cancelled" || before.status === "no-show") return "added";
    return Date.parse(before.start) !== at ? "moved" : null;
  }
  if (!before || before.status === after.status) return null;
  if (after.status === "cancelled") return ahead ? "cancelled" : null;
  if (after.status === "no-show") return now.getTime() - at < 3 * 86400000 ? "noshow" : null;
  return null;
}

/** What fills a template's blanks, in its own order. Dates and times are Indian time. */
export function reminderValues(name: string, start: string, s: ReminderSettings, blanks: Blank[], clinic = ""): string[] {
  const at = new Date(start);
  const all: Record<Blank, string> = {
    name: (name.trim().split(/\s+/)[0] || "there").slice(0, 40),
    clinic: s.orgName,
    date: new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" }).format(at),
    time: new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(at).toUpperCase(),
    address: /richmond/i.test(clinic) ? RICHMOND_ADDRESS : s.address,
    phone: s.phone,
  };
  return blanks.map((b) => all[b]);
}
