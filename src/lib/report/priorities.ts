/**
 * Which areas a patient should focus on, and their four-letter skin type. Higher score is better
 * skin. Pure module.
 */
import { CAUTION_AREAS, type CautionArea } from "@/src/lib/report/skinCautions";

export const AREA_TITLES: Record<CautionArea, string> = {
  active_acne: "Breakouts",
  acne_scar: "Acne marks",
  pigmentation: "Dark spots",
  under_eye: "Under-eye area",
  wrinkles: "Fine lines",
  sagging_volume: "Firmness and collagen",
};

/** The lowest area counts as clearly the worst when the next one is this many points better. */
export const CLEAR_GAP = 10;

/** The area behind what the patient wrote or picked in the questionnaire, if it is one we score. */
export function concernArea(text: unknown): CautionArea | null {
  const t = typeof text === "string" ? text.toLowerCase() : "";
  if (/scar|acne mark/.test(t)) return "acne_scar";
  if (/acne|pimple|breakout/.test(t)) return "active_acne";
  if (/dark circle|under.?eye/.test(t)) return "under_eye";
  if (/pigment|melasma|freckle|dark spot|uneven|tan\b|tanning/.test(t)) return "pigmentation";
  if (/wrinkle|fine line|ag(e)?ing/.test(t)) return "wrinkles";
  if (/sag|firm|volume|collagen|elasticity/.test(t)) return "sagging_volume";
  return null;
}

/**
 * Up to three areas, most important first. The scores decide when one area is clearly the worst.
 * When they are close, the patient's own concern goes first, if it is one of the close ones.
 */
export function pickPriorities(
  values: Partial<Record<string, unknown>> | null | undefined,
  concern: unknown,
  skip: readonly CautionArea[] = []
): CautionArea[] {
  const ranked = CAUTION_AREAS.flatMap((key) => {
    const value = values?.[key];
    return !skip.includes(key) && typeof value === "number" && Number.isFinite(value) ? [{ key, value }] : [];
  }).sort((a, b) => a.value - b.value);
  const own = concernArea(concern);
  const lowest = ranked[0];
  if (lowest && own && ranked[1] && ranked[1].value - lowest.value < CLEAR_GAP) {
    const at = ranked.findIndex((r) => r.key === own);
    if (at > 0 && ranked[at]!.value - lowest.value < CLEAR_GAP) ranked.unshift(...ranked.splice(at, 1));
  }
  return ranked.slice(0, 3).map((r) => r.key);
}

export const priorityLines = (areas: CautionArea[]): string =>
  areas.map((a, i) => `${i + 1}. ${AREA_TITLES[a]}`).join("\n");

export const SKIN_TYPE_SCARS_BELOW = 50;
export const SKIN_TYPE_WRINKLED_FROM_AGE = 35;

export type SkinTypeCode = { code: string; words: string[] };

/**
 * The clinic's rule: Oily when acne marks score low, else Combinational; always Sensitive and
 * Tan; Non-wrinkled below 35, Wrinkled from 35. Nothing without an age and an acne mark score.
 */
export function skinTypeCode(acneScarScore: unknown, age: unknown): SkinTypeCode | null {
  if (typeof acneScarScore !== "number" || !Number.isFinite(acneScarScore)) return null;
  if (typeof age !== "number" || !(age > 0)) return null;
  const oily = acneScarScore < SKIN_TYPE_SCARS_BELOW;
  const wrinkled = age >= SKIN_TYPE_WRINKLED_FROM_AGE;
  return {
    code: `${oily ? "O" : "C"}ST${wrinkled ? "W" : "N"}`,
    words: [oily ? "Oily" : "Combinational", "Sensitive", "Tan", wrinkled ? "Wrinkled" : "Non-wrinkled"],
  };
}

/* reports saved before 2 January 2027 hold the earlier names */
const RENAMED: Record<string, [string, string]> = {
  Moderate: ["C", "Combinational"],
  Resistant: ["S", "Sensitive"],
  Pigmented: ["T", "Tan"],
  Tight: ["N", "Non-wrinkled"],
};

/** A skin type, saved or new, under the current names. */
export function currentSkinType(t: SkinTypeCode): SkinTypeCode {
  return {
    code: t.words.map((w, i) => RENAMED[w]?.[0] ?? t.code[i]).join(""),
    words: t.words.map((w) => RENAMED[w]?.[1] ?? w),
  };
}
