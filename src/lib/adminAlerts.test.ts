import { describe, expect, it } from "vitest";
import { adminAlertRecipients, loginAlertDue } from "@/src/lib/adminAlerts";

describe("admin alerts", () => {
  it("reads a comma separated list and drops anything that is not an email", () => {
    expect(adminAlertRecipients("a@x.com, b@y.in;nonsense ,")).toEqual(["a@x.com", "b@y.in"]);
    expect(adminAlertRecipients("")).toEqual([]);
    expect(adminAlertRecipients(undefined)).toEqual([]);
  });

  it("sends one login alert per person per hour", () => {
    const t = 1_000_000;
    expect(loginAlertDue("u1", t)).toBe(true);
    expect(loginAlertDue("u1", t + 59 * 60_000)).toBe(false);
    expect(loginAlertDue("u1", t + 61 * 60_000)).toBe(true);
    expect(loginAlertDue("u2", t)).toBe(true);
  });
});
