import { describe, expect, it } from "vitest";
import { weekKey, weeklyUsageDue } from "@/src/lib/weeklyUsageTiming";

describe("weekly usage email timing", () => {
  it("is due on Monday from 9 am, and not otherwise", () => {
    expect(weeklyUsageDue("2026-12-14", "08:59")).toBe(false);
    expect(weeklyUsageDue("2026-12-14", "09:00")).toBe(true);
    expect(weeklyUsageDue("2026-12-14", "23:30")).toBe(true);
    expect(weeklyUsageDue("2026-12-15", "10:00")).toBe(false);
    expect(weeklyUsageDue("2026-12-13", "10:00")).toBe(false);
  });
  it("uses the Monday as the week's key", () => {
    expect(weekKey("2026-12-14")).toBe("2026-12-14");
    expect(weekKey("2026-12-20")).toBe("2026-12-14");
    expect(weekKey("2026-12-21")).toBe("2026-12-21");
  });
});
