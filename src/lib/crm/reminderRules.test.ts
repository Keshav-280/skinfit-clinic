import { describe, expect, it } from "vitest";
import { dueReminder, REMINDER_DEFAULTS, reminderSettings, reminderValues } from "@/src/lib/crm/reminderRules";

const now = new Date("2027-01-05T04:30:00Z"); // 10:00 am IST
const inMinutes = (m: number) => new Date(now.getTime() + m * 60000).toISOString();

describe("appointment reminders", () => {
  it("are due a day before and half an hour before, and at no other time", () => {
    expect(dueReminder(inMinutes(24 * 60), "scheduled", now)).toBe("24h");
    expect(dueReminder(inMinutes(23 * 60 + 5), "confirmed", now)).toBe("24h");
    expect(dueReminder(inMinutes(30), "scheduled", now)).toBe("30m");
    for (const m of [25 * 60, 12 * 60, 31, 4, -10]) expect(dueReminder(inMinutes(m), "scheduled", now)).toBeNull();
  });
  it("are never sent for cancelled, missed or already arrived appointments", () => {
    for (const s of ["cancelled", "no-show", "check-in", "check-out"]) expect(dueReminder(inMinutes(30), s, now)).toBeNull();
  });
  it("fill the six blanks in Indian time", () => {
    const v = reminderValues("Priya Francis", "2027-01-06T04:30:00Z", REMINDER_DEFAULTS);
    expect(v).toHaveLength(6);
    expect(v[0]).toBe("Priya");
    expect(v[2]).toContain("6 Jan");
    expect(v[3]).toContain("10:00");
  });
  it("stay off unless switched on, whatever is saved", () => {
    expect(reminderSettings(null).on24).toBe(false);
    expect(reminderSettings({ on24: "yes", on30: 1, template24: "Bad Name!" })).toMatchObject({ on24: false, on30: false, template24: REMINDER_DEFAULTS.template24 });
  });
});
