/**
 * Works out the report lines that depend on the staff scores and the profile, so they can be saved
 * with the report and never change after release. Pure module.
 */
import { skinTypeCode } from "@/src/lib/report/priorities";
import { buildGlance } from "@/src/lib/report/reportGlance";
import type { FrozenReportLines } from "@/src/lib/report/kaiReportSnapshot";

type GlanceInput = Parameters<typeof buildGlance>[0];

/** True once staff have scored the scan; only then are the lines final. */
export function hasStaffScores(scores: unknown): boolean {
  const staff = (scores as { staffReview?: { scores?: unknown } } | null)?.staffReview?.scores;
  return Boolean(staff) && typeof staff === "object" && Object.keys(staff as object).length > 0;
}

export function computeFrozenLines(input: GlanceInput & { acneScarScore: unknown }): FrozenReportLines | null {
  if (!hasStaffScores(input.scores)) return null;
  return {
    glance: buildGlance(input),
    skinType: skinTypeCode(input.acneScarScore, input.age),
  };
}
