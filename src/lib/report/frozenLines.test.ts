import { describe, expect, it } from "vitest";
import { computeFrozenLines, hasStaffScores } from "@/src/lib/report/frozenLines";
import { mergeFrozen, readKaiReportSnapshot } from "@/src/lib/report/kaiReportSnapshot";

const staff = { active_acne: 30, acne_scar: 40, pigmentation: 55, under_eye: 62, wrinkles: 80, sagging_volume: 75 };
const llm = { summary: "Hi Asha. Your skin held steady this week.", glance: { doing_well: "a.", needs_attention: "b.", avoid: "c." }, actions: [] };

describe("frozen report lines", () => {
  it("are worked out only once staff have scored the scan", () => {
    expect(hasStaffScores({})).toBe(false);
    expect(hasStaffScores({ staffReview: { scores: {} } })).toBe(false);
    expect(computeFrozenLines({ llm, scores: {}, concern: "acne", age: 30, acneScarScore: 40 })).toBeNull();
  });

  it("hold the priorities, goals, caution and skin type as they were when saved", () => {
    const scores = { staffReview: { scores: staff } };
    const frozen = computeFrozenLines({ llm, scores, concern: "acne", age: 30, acneScarScore: 40 })!;
    expect(frozen.glance?.lines.find((l) => l.label === "Skin Care Cautions")?.text).toMatch(/pimples|cleanser/i);
    expect(frozen.glance?.lines.some((l) => l.label === "Your Priorities")).toBe(false);
    expect(frozen.skinType?.code).toBe("ORPT");
    // Saved with the report, so a later change of age or concern is read from the saved copy.
    const saved = { kaiReportSnapshot: { kind: "initial", generatedAt: "2026-12-17", aiUnavailable: false, report: {}, scoreScale: 100, comparison: "last_scan_only", frozen } };
    const read = readKaiReportSnapshot(saved)!;
    expect(read.frozen).toEqual(frozen);
    const later = computeFrozenLines({ llm, scores, concern: "dark spots", age: 40, acneScarScore: 40 })!;
    expect(later.skinType?.code).toBe("ORPW");
    expect(read.frozen?.skinType?.code).toBe("ORPT");
  });

  it("are absent on a report saved before this change", () => {
    const old = { kaiReportSnapshot: { kind: "initial", generatedAt: "2026-12-01", aiUnavailable: false, report: {}, scoreScale: 100, comparison: "last_scan_only" } };
    expect(readKaiReportSnapshot(old)?.frozen).toBeUndefined();
  });

  it("saves the headline and the notes, and later saves only fill in what is missing", () => {
    const scores = { staffReview: { scores: staff } };
    const fresh = computeFrozenLines({ llm, scores, concern: "acne", age: 30, acneScarScore: 40, paramRows: [{ key: "active_acne", score100: 30 }] })!;
    expect(fresh.headline).toBe("Breakouts are the key area to focus on this week.");
    expect(fresh.findings?.active_acne).toMatch(/biggest opportunity/);
    const old = { glance: null, skinType: null };
    const merged = mergeFrozen({ ...old, headline: undefined }, fresh);
    expect(merged.headline).toBe(fresh.headline);
    // Something already saved is never replaced.
    expect(mergeFrozen({ ...fresh, headline: "Kept as saved." }, { ...fresh, headline: "New." }).headline).toBe("Kept as saved.");
  });
});
