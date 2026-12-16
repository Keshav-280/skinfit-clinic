/**
 * "Skin Care Cautions": fixed, clinic-editable advice for the patient's main concern, so the line
 * is always tied to their result and never invented. Plain habits and kinds of product only.
 * Pure module.
 */
export const CAUTION_AREAS = ["active_acne", "acne_scar", "pigmentation", "under_eye", "wrinkles", "sagging_volume"] as const;
export type CautionArea = (typeof CAUTION_AREAS)[number];

export const SKIN_CAUTIONS: Record<CautionArea, string> = {
  active_acne:
    "For breakouts: use a gentle cleanser every morning and night, and after sweating. Do not squeeze or pick pimples, as this may leave marks.",
  acne_scar:
    "For acne marks: wear sunscreen every morning, as sun may make marks last longer. Do not pick or scrub them.",
  pigmentation:
    "For dark spots: wear sunscreen every morning and apply it again when outdoors. Avoid midday sun and hard scrubbing, which may darken spots.",
  under_eye:
    "For the under-eye area: sleep on time, apply moisturiser gently around the eyes, and avoid rubbing them.",
  wrinkles:
    "For fine lines: use a moisturiser daily and sunscreen every morning. Avoid long hours in the sun without cover.",
  sagging_volume:
    "For firmness: wear sunscreen daily, drink enough water and avoid smoking, as these may help your skin stay firm for longer.",
};

/** The area with the lowest value (higher is better skin). Ties go to the order above. */
export function majorConcern(
  values: Partial<Record<string, unknown>> | null | undefined,
  skip: readonly CautionArea[] = []
): CautionArea | null {
  let best: { key: CautionArea; value: number } | null = null;
  for (const key of CAUTION_AREAS) {
    const value = values?.[key];
    if (skip.includes(key) || typeof value !== "number" || !Number.isFinite(value)) continue;
    if (!best || value < best.value) best = { key, value };
  }
  return best?.key ?? null;
}
