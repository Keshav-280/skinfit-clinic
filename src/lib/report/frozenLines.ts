/**
 * Works out the report lines that depend on the staff scores and the profile, so they can be saved
 * with the report and never change after release. Pure module.
 */
import { buildAdvice, findingsFor } from "@/src/lib/report/adviceLibrary";
import { skinTypeCode } from "@/src/lib/report/priorities";
import { buildGlance } from "@/src/lib/report/reportGlance";
import type { FrozenReportLines } from "@/src/lib/report/kaiReportSnapshot";

type GlanceInput = Parameters<typeof buildGlance>[0];

/** True once staff have scored the scan; only then are the lines final. */
export function hasStaffScores(scores: unknown): boolean {
  const staff = (scores as { staffReview?: { scores?: unknown } } | null)?.staffReview?.scores;
  return Boolean(staff) && typeof staff === "object" && Object.keys(staff as object).length > 0;
}

export function computeFrozenLines(
  input: GlanceInput & { acneScarScore: unknown; paramRows?: Array<{ key: string; score100: number }> }
): FrozenReportLines | null {
  if (!hasStaffScores(input.scores)) return null;
  return {
    glance: buildGlance(input),
    skinType: skinTypeCode(input.acneScarScore, input.age),
    headline: buildAdvice({
      values: (input.scores as { staffReview?: { scores?: Record<string, unknown> } }).staffReview?.scores,
      concern: input.concern,
      age: input.age,
    })?.headline,
    findings: input.paramRows ? findingsFor(input.paramRows, input.age) : undefined,
  };
}
