import { describe, expect, it } from "vitest";
import { careReminderText, dueCareReminders, type CareEvent } from "@/src/lib/careReminders";

const step = (over: Partial<CareEvent> = {}): CareEvent => ({
  id: "1", patientId: "p", title: "Skip retinol for 3 days", kind: "pre_treatment", ymd: "2026-12-12", hm: "10:00", ...over,
});
const due = (events: CareEvent[], ymd: string, hm: string) => dueCareReminders(events, ymd, hm).length;

describe("care reminders", () => {
  it("waits until 24 hours before the step starts", () => {
    expect(due([step()], "2026-12-11", "09:00")).toBe(0); // 25 hours ahead
    expect(due([step()], "2026-12-11", "10:00")).toBe(1); // exactly 24 hours ahead
  });

  it("still sends shortly after the start, but not long after", () => {
    expect(due([step()], "2026-12-12", "15:00")).toBe(1);
    expect(due([step()], "2026-12-12", "17:00")).toBe(0);
  });

  it("treats a step with no time as starting at 9 in the morning", () => {
    expect(due([step({ hm: null })], "2026-12-11", "09:00")).toBe(1);
    expect(due([step({ hm: null })], "2026-12-11", "08:00")).toBe(0);
  });

  it("only handles doctor-added before and after treatment steps", () => {
    expect(due([step({ kind: "general" })], "2026-12-12", "09:00")).toBe(0);
    expect(due([step({ kind: "post_treatment" })], "2026-12-12", "09:00")).toBe(1);
  });

  it("repeats the doctor's own title and adds no advice", () => {
    const text = careReminderText(step());
    expect(text).toContain("Skip retinol for 3 days");
    expect(text).toContain("Saturday, 12 Dec at 10:00");
    expect(text).toContain("a step before your treatment");
    expect(careReminderText(step({ kind: "post_treatment" }))).toContain("a step after your treatment");
  });
});
