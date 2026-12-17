/**
 * The machine's measures mapped to the six areas the app talks about, and the "At a glance" lines
 * for page one of the machine report. Pure module.
 */
import type { ScoreRow } from "@/src/lib/medixora/report";
import { AREA_TITLES, pickPriorities, priorityLines } from "@/src/lib/report/priorities";
import { cautionFor } from "@/src/lib/report/adviceLibrary";
import type { CautionArea } from "@/src/lib/report/skinCautions";
import {
  EARLY_PIGMENTATION_LINE,
  hasEarlyPigmentation,
} from "@/src/lib/scanReview/firstLookRules";

/** Which machine measures stand for each area. The machine has none for acne scars or under-eye. */
const MACHINE_MEASURES: Partial<Record<CautionArea, string[]>> = {
  active_acne: ["Acne"],
  pigmentation: ["Superficial pigment", "Deep Pigment", "Brown pigment", "Mixed spot"],
  wrinkles: ["Wrinkle"],
  sagging_volume: ["Collagen"],
};

/** The basic routine in one line each, so page one stays readable. */
export const PRINT_ROUTINE: readonly string[] = [
  "Cleanser: wash gently morning and night, so dirt and oil do not stay in your pores.",
  "Toner: use a gentle, alcohol-free one to refresh your skin after washing.",
  "Moisturiser: apply daily, even on oily skin, to help keep its outer layer healthy.",
  "Sunscreen: every morning, and again outdoors, as sun causes tanning and dark spots.",
];

/** Front-view scores for the areas the machine measures; several measures are averaged. */
export function sixFromMachine(scores: ScoreRow[]): Partial<Record<CautionArea, number>> {
  const out: Partial<Record<CautionArea, number>> = {};
  for (const [area, names] of Object.entries(MACHINE_MEASURES) as [CautionArea, string[]][]) {
    const found = names.flatMap((n) => {
      const v = scores.find((r) => r.name === n)?.front;
      return typeof v === "number" ? [v] : [];
    });
    if (found.length) out[area] = Math.round(found.reduce((a, b) => a + b, 0) / found.length);
  }
  return out;
}

export type GlanceLine = { label: string; text: string };

export function machineGlance(scores: ScoreRow[], patient: { concern?: unknown; age?: unknown }): GlanceLine[] {
  const values = sixFromMachine(scores);
  const age = typeof patient.age === "number" && patient.age > 0 ? patient.age : null;
  const priorities = pickPriorities(values, patient.concern, age != null && age < 35 ? ["wrinkles"] : []);
  const top = priorities[0];
  const best = (Object.entries(values) as [CautionArea, number][]).sort((a, b) => b[1] - a[1])[0];
  const lines: GlanceLine[] = [];
  if (priorities.length) lines.push({ label: "Your Priorities", text: priorityLines(priorities).replace(/\n/g, "  \u00B7  ") });
  // Only praise an area the machine itself rates as good.
  if (best && best[1] >= 60 && best[0] !== top) {
    lines.push({ label: "What Looks Good", text: `${AREA_TITLES[best[0]]}: an area of strength in your skin.` });
  }
  if (top) {
    const early = hasEarlyPigmentation(age, values.pigmentation) ? ` ${EARLY_PIGMENTATION_LINE}` : "";
    lines.push({ label: "Needs Care", text: `${AREA_TITLES[top]}: the key area to focus on right now.${early}` });
  }
  lines.push({ label: "Weekly Skin Goals", text: PRINT_ROUTINE.join("\n") });
  if (top) lines.push({ label: "Skin Care Cautions", text: cautionFor(top, values[top] ?? 0) });
  return lines;
}
