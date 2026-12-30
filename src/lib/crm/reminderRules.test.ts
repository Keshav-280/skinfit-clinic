import { describe, expect, it } from "vitest";
import { dueReminders, REMINDER_DEFAULTS, reminderSettings, reminderValues } from "@/src/lib/crm/reminderRules";
import { toChoice, toNewTemplate } from "@/src/lib/crm/templateRules";

const now = new Date("2027-01-05T04:30:00Z"); // 10:00 am IST
const inMinutes = (m: number) => new Date(now.getTime() + m * 60000).toISOString();
const on = REMINDER_DEFAULTS.reminders.map((r) => ({ ...r, on: true }));
const due = (m: number, status = "scheduled") => dueReminders(inMinutes(m), status, now, on).map((r) => r.id);

describe("appointment reminders", () => {
  it("are due at their own time before the visit and at no other", () => {
    expect(due(24 * 60)).toEqual(["day"]);
    expect(due(23 * 60 + 5, "confirmed")).toEqual(["day"]);
    expect(due(30)).toEqual(["soon"]);
    for (const m of [25 * 60, 12 * 60, 31, 14, -10]) expect(due(m)).toEqual([]);
  });
  it("are never sent for cancelled, missed or already arrived appointments, or while off", () => {
    for (const s of ["cancelled", "no-show", "check-in", "check-out"]) expect(due(30, s)).toEqual([]);
    expect(dueReminders(inMinutes(30), "scheduled", now, REMINDER_DEFAULTS.reminders)).toEqual([]);
  });
  it("can be any number of times between ten minutes and two weeks, each once", () => {
    const make = (amount: number, unit: string) => ({ ...on[0], id: unit + amount, amount, unit });
    const s = reminderSettings({ reminders: [make(2, "days"), make(48, "hours"), make(2, "hours"), make(5, "minutes"), make(20, "days")] });
    expect(s.reminders.map((r) => r.id)).toEqual(["days2", "hours2"]);
    expect(reminderSettings({ reminders: [] }).reminders).toEqual([]);
  });
  it("fill a template's own blanks in Indian time", () => {
    const v = reminderValues("Priya Francis", "2027-01-06T04:30:00Z", REMINDER_DEFAULTS, ["name", "date", "time"]);
    expect(v[0]).toBe("Priya");
    expect(v[1]).toContain("6 Jan");
    expect(v[2]).toContain("10:00");
  });
  it("stay off unless switched on, whatever is saved", () => {
    const s = reminderSettings({ reminders: [{ ...on[0], on: "yes", template: "Bad Name!" }] });
    expect(s.reminders[0]).toMatchObject({ on: false, template: REMINDER_DEFAULTS.reminders[0].template });
    expect(reminderSettings({ on24: "yes", on30: true }).reminders.map((r) => r.on)).toEqual([false, true]);
  });
});

describe("message wordings", () => {
  const meta = (text: string, samples: string[], category = "UTILITY") => ({ name: "t_1", language: "en", status: "APPROVED", category, components: [{ type: "BODY", text, example: { body_text: [samples] } }] });
  it("show the words with readable blanks, and leave out what cannot be filled", () => {
    expect(toChoice(meta("Hi {{1}}, see you at {{2}}.", ["customerFirstName", "bookingTime"]))).toMatchObject({ text: "Hi {name}, see you at {time}.", blanks: ["name", "time"] });
    expect(toChoice(meta("Hi {{1}}, your code is {{2}}.", ["customerFirstName", "couponCode"]))).toBeNull();
    expect(toChoice(meta("Big offer {{1}}!", ["customerFirstName"], "MARKETING"))).toBeNull();
    expect(toChoice({ ...meta("Hi {{1}}.", ["customerFirstName"]), components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "Hi" }] })).toBeNull();
  });
  it("turn a new message into a template that reads back the same", () => {
    const written = "Hi {name}, we will see you on {date} at {time}. Call {phone} for help.";
    const made = toNewTemplate(written, 1000) as { body: { name: string; components: Array<{ text: string; example: { body_text: string[][] } }> } };
    expect(made.body.name).toMatch(/^kaiceo_[a-z0-9]+$/);
    expect(made.body.components[0].text).toContain("{{4}}");
    expect(toChoice({ ...made.body, status: "APPROVED", category: "UTILITY" } as never)?.text).toBe(written);
  });
  it("say what is wrong before Meta does", () => {
    for (const bad of ["short", "{name}, we will see you soon at the clinic", "We will see you soon at the clinic, {name}", "Hi {nickname}, we will see you soon at the clinic."]) {
      expect(toNewTemplate(bad, 1)).toHaveProperty("error");
    }
  });
});
