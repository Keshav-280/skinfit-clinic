import { describe, expect, it } from "vitest";
import { reportLocked } from "./reportLock";

describe("report lock", () => {
  it("locks only newer scans that staff have not scored", () => {
    expect(reportLocked(new Date("2027-01-02T10:00:00+05:30"), false)).toBe(true);
    expect(reportLocked(new Date("2027-01-02T10:00:00+05:30"), true)).toBe(false);
    expect(reportLocked(new Date("2026-12-31T23:00:00+05:30"), false)).toBe(false);
  });
});
