import { describe, expect, it } from "vitest";
import { countByPeriod, testAccountIds } from "@/src/lib/usage/summary";

const now = new Date("2026-12-04T12:00:00Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * 24 * 3600_000);
const patient = (id: string, email: string, phone: string | null = null) => ({
  id,
  email,
  phone,
  createdAt: now,
});

describe("usage report", () => {
  it("leaves out the founder's test email, its Gmail aliases and the same mobile number", () => {
    const ids = testAccountIds([
      patient("a", "Keshav10580@gmail.com", "9000000001"),
      patient("b", "keshav.10580+test@gmail.com"),
      patient("c", "919000000001@phone.skinfitwellness.in", "9000000001"),
      patient("d", "someone@gmail.com", "9000000002"),
      patient("e", "other@gmail.com"),
    ]);
    expect([...ids].sort()).toEqual(["a", "b", "c"]);
  });

  it("counts only counted patients, by period", () => {
    const events = [
      { userId: "d", at: daysAgo(1) },
      { userId: "d", at: daysAgo(2) },
      { userId: "d", at: daysAgo(10) },
      { userId: "e", at: daysAgo(60) },
      { userId: "a", at: daysAgo(1) },
    ];
    const counted = new Set(["d", "e"]);
    expect(countByPeriod(events, counted, now)).toEqual([2, 1, 3, 4]);
    expect(countByPeriod(events, counted, now, true)).toEqual([1, 1, 1, 2]);
  });
});
