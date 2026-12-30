import { describe, expect, it } from "vitest";
import { bookingTimes, staffFree } from "@/src/lib/crm/botBookingRules";
import { bookingEvent, REMINDER_DEFAULTS, reminderSettings, reminderValues } from "@/src/lib/crm/reminderRules";
import { normalizeBotAnswer } from "@/src/lib/wa/core";

const now = new Date("2027-01-05T04:30:00Z"); // Tuesday 10:00 am IST
const b = { date: "2027-01-06", time: "17:00", clinic: "Koramangala" as const };
const t = bookingTimes(b, now) as { start: string; end: string };

describe("booking by the bot", () => {
  it("takes only a future time inside clinic hours", () => {
    expect(t.start).toBe("2027-01-06T11:30:00.000Z");
    expect(bookingTimes({ ...b, date: "2027-01-05", time: "10:00" }, now)).toBe("past");
    expect(bookingTimes({ ...b, time: "20:00" }, now)).toBe("closed");
    expect(bookingTimes({ ...b, time: "09:30" }, now)).toBe("closed");
    expect(bookingTimes({ ...b, date: "2027-06-01" }, now)).toBe("far");
  });
  it("never books over a holiday, a day off or another visit", () => {
    expect(staffFree({}, b, t, [])).toBe(true);
    expect(staffFree({ leaves: [{ from: "2027-01-06" }] }, b, t, [])).toBe(false);
    expect(staffFree({ hours: { "3": { on: false } } }, b, t, [])).toBe(false);
    expect(staffFree({ hours: { "3": { on: true, from: "10:00", to: "17:00" } } }, b, t, [])).toBe(false);
    expect(staffFree({}, b, t, [{ start: "2027-01-06T11:45:00Z", end: "2027-01-06T12:15:00Z", status: "scheduled" }])).toBe(false);
    expect(staffFree({}, b, t, [{ start: t.start, end: t.end, status: "cancelled" }])).toBe(true);
  });
  it("accepts only a complete booking from the model", () => {
    const base = { replies: ["ok"] };
    expect(normalizeBotAnswer({ ...base, booking: { date: "2027-01-06", time: "5:00", clinic: "richmond road" } })?.booking).toEqual({ date: "2027-01-06", time: "05:00", clinic: "Richmond Road" });
    for (const bad of [null, { date: "tomorrow", time: "17:00", clinic: "Koramangala" }, { date: "2027-01-06", time: "6 to 8", clinic: "Koramangala" }, { date: "2027-01-06", time: "17:00", clinic: "Indiranagar" }]) {
      expect(normalizeBotAnswer({ ...base, booking: bad })?.booking).toBeUndefined();
    }
  });
  it("stays off until staff switch it on", () => {
    expect(reminderSettings({ botBooking: "true" }).botBooking).toBe(false);
  });
});

describe("messages about a booking", () => {
  const ahead = { start: "2027-01-06T11:30:00Z", status: "scheduled" };
  it("say what changed, and nothing when only notes changed", () => {
    expect(bookingEvent(undefined, ahead, now)).toBe("added");
    expect(bookingEvent(ahead, ahead, now)).toBeNull();
    expect(bookingEvent(ahead, { ...ahead, status: "confirmed" }, now)).toBeNull();
    expect(bookingEvent(ahead, { ...ahead, start: "2027-01-07T11:30:00Z" }, now)).toBe("moved");
    expect(bookingEvent(ahead, { ...ahead, status: "cancelled" }, now)).toBe("cancelled");
    expect(bookingEvent({ start: "2027-01-05T04:00:00Z", status: "scheduled" }, { start: "2027-01-05T04:00:00Z", status: "no-show" }, now)).toBe("noshow");
    expect(bookingEvent(undefined, { start: "2026-12-01T11:30:00Z", status: "scheduled" }, now)).toBeNull();
  });
  it("leave the address out of cancellations and use the branch booked", () => {
    const { cancelled, added } = REMINDER_DEFAULTS.events;
    expect(reminderValues("Asha", ahead.start, REMINDER_DEFAULTS, cancelled.blanks)).toHaveLength(5);
    expect(reminderValues("Asha", ahead.start, REMINDER_DEFAULTS, added.blanks, "Richmond Road")[4]).toContain("Richmond");
  });
});
