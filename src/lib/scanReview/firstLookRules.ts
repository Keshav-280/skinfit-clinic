/**
 * The "first look" a patient sees while their scan waits for the clinic's review: a then-versus-now
 * photo comparison and a short at-a-glance summary, with NO scores. Everything else stays locked
 * until staff release the full report.
 *
 * Pure module (no database, no AI): safe in the browser, the web server and the ml-worker.
 */
import type { ReportGlance } from "@/src/lib/report/reportGlance";

/** The one line shown on every locked section. */
export const FIRST_LOOK_LOCKED_LINE =
  "This section will be unlocked after a detailed review by the dermatologist at the clinic.";

/** Sections of the full report that stay locked until the review is done. */
export const FIRST_LOOK_LOCKED_SECTIONS = [
  "Your skin scores",
  "Face map and marked areas",
  "What changed since your last scan",
  "What may be behind it",
  "Your week",
  "Focus next week",
  "Your next step",
] as const;

export type FirstLookArea = {
  key: "active_acne" | "acne_scar" | "pigmentation" | "under_eye" | "wrinkles" | "sagging_volume";
  /** How the patient hears about this area. */
  words: string;
  /** What the checker looks for in the text. */
  pattern: RegExp;
};

export const FIRST_LOOK_AREAS: readonly FirstLookArea[] = [
  { key: "active_acne", words: "breakouts", pattern: /\b(breakouts?|pimples?|active acne|acne)\b/i },
  { key: "acne_scar", words: "acne marks", pattern: /\b(acne marks?|acne scars?|scars?|marks)\b/i },
  { key: "pigmentation", words: "dark spots", pattern: /\b(dark spots?|pigmentation|uneven (tone|skin))\b/i },
  { key: "under_eye", words: "under-eye area", pattern: /\b(under-?eyes?|dark circles?)\b/i },
  { key: "wrinkles", words: "fine lines", pattern: /\b(fine lines?|wrinkles?)\b/i },
  { key: "sagging_volume", words: "firmness", pattern: /\b(firmness|elasticity|sagging|volume)\b/i },
] as const;

export type Standing = "strongest" | "in between" | "needs the most care";

export type AreaStanding = { key: FirstLookArea["key"]; words: string; standing: Standing };

/**
 * Where each area stands compared with the patient's other areas, from the model's own reading
 * (higher is better skin). Only the order is used; no number leaves this function.
 */
export function standingsFromValues(values: Partial<Record<FirstLookArea["key"], number>>): AreaStanding[] {
  const known = FIRST_LOOK_AREAS.flatMap((a) => {
    const v = values[a.key];
    return typeof v === "number" && Number.isFinite(v) ? [{ area: a, v }] : [];
  }).sort((x, y) => x.v - y.v);
  if (known.length < 3) return [];
  const pick = Math.min(2, Math.floor(known.length / 3));
  return known.map(({ area }, i) => ({
    key: area.key,
    words: area.words,
    standing:
      i < pick ? "needs the most care" : i >= known.length - pick ? "strongest" : "in between",
  }));
}

export type FirstLookText = {
  intro: string;
  doing_well: string;
  needs_attention: string;
  goal: string;
  avoid: string;
};

const WORDS = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const BANNED = /\b(declin\w*|trending|baseline|parameters?|diagnos\w*|scores?|points?|grade|percent\w*|out of)\b/i;
const EMOJI = /[\u{1F000}-\u{1FFFF}☀-➿]/u;

const FIELDS: Array<[keyof FirstLookText, string, number, number]> = [
  ["intro", "intro", 8, 40],
  ["doing_well", "doing_well", 5, 36],
  ["needs_attention", "needs_attention", 5, 36],
  ["goal", "goal", 4, 30],
  ["avoid", "avoid", 4, 30],
];

/** What code can check exactly. An empty list means the text may go to the AI checker. */
export function checkFirstLook(text: FirstLookText, standings: AreaStanding[]): string[] {
  const problems: string[] = [];
  for (const [key, name, min, max] of FIELDS) {
    const value = typeof text[key] === "string" ? text[key].trim() : "";
    if (!value) {
      problems.push(`${name} is missing.`);
      continue;
    }
    const n = WORDS(value);
    if (n < min || n > max) problems.push(`${name} must be ${min} to ${max} words (it is ${n}).`);
    if (/\d/.test(value)) problems.push(`${name} must not contain any digit, number, score or percentage.`);
    if (BANNED.test(value)) problems.push(`${name} uses a word that is not allowed here (score, points, grade, declined, trending, baseline, parameter, diagnosis).`);
    if (/!/.test(value) || EMOJI.test(value)) problems.push(`${name} must not have exclamation marks or emojis.`);
    if (!/[.?]$/.test(value)) problems.push(`${name} must be a finished sentence ending in a full stop.`);
    if (/—|–/.test(value)) problems.push(`${name} must not use long dashes.`);
  }
  const named = (field: string, who: AreaStanding["standing"]) =>
    standings.filter((s) => s.standing === who && (FIRST_LOOK_AREAS.find((a) => a.key === s.key)?.pattern.test(field) ?? false));
  const care = standings.filter((s) => s.standing === "needs the most care");
  const best = standings.filter((s) => s.standing === "strongest");
  if (standings.length) {
    if (care.length && named(text.needs_attention ?? "", "needs the most care").length === 0) {
      problems.push(`needs_attention must name at least one of: ${care.map((s) => s.words).join(", ")}.`);
    }
    if (best.length && named(text.doing_well ?? "", "strongest").length === 0) {
      problems.push(`doing_well must name at least one of: ${best.map((s) => s.words).join(", ")}.`);
    }
    if (named(text.doing_well ?? "", "needs the most care").length > 0) {
      problems.push("doing_well must not praise an area that needs the most care.");
    }
    if (named(text.needs_attention ?? "", "strongest").length > 0) {
      problems.push("needs_attention must not criticise an area that looks strongest.");
    }
  }
  return problems;
}

/** The rulebook for the AI checker. Rules 5 and 6 are only tone and repetition. */
export const FIRST_LOOK_REVIEW_RULES = `You are the safety checker for the first look a clinic patient reads while their scan waits for a dermatologist's review. Another AI wrote the CANDIDATE from the DATA. Check ONLY the six rules below. Each problem you report must quote words that really appear in the CANDIDATE.

1. MEDICAL. The text names a medicine, prescription product, active ingredient (retinol, acids, niacinamide, vitamin C and the like), brand, dose, treatment, device or procedure (peel, laser, microneedling), or names a real medical condition or diagnosis (melasma, rosacea, eczema, psoriasis, cancer). NOT problems: plain skin words (dark spots, dark circles, pimples, breakouts, acne marks, uneven tone, fine lines, firmness) and everyday habits (sunscreen, cleanser, moisturiser, sleep, water, hats, not picking spots).
2. NUMBERS. Any number, score, grade, percentage or "points". There must be none.
3. BEYOND THE DATA. The text mentions an area that is not in the DATA, says an area looks strong when the DATA says it needs the most care (or the reverse), claims any change or trend compared with earlier scans, or states a result as final. It may describe this as a first look that the clinic's dermatologist will confirm.
4. CAUSE. A flat statement that one thing caused another. Hedged wording (may, tends to) is fine.
5. TONE (soft). Cold, clinical, alarming or shaming wording.
6. REPEAT (soft). Two parts say almost exactly the same sentence.

Reply with ONLY JSON: {"issues": [{"rule": 1-6, "quote": "exact words copied from the CANDIDATE", "why": "one short sentence"}]}. If nothing is wrong reply {"issues": []}. Never report a problem you cannot quote.`;

/** The labelled lines shown under "At a glance". No "Focus Areas" line: nothing is marked yet. */
export function firstLookGlance(text: FirstLookText | null | undefined): ReportGlance | null {
  if (!text) return null;
  const entries: Array<[string, string]> = [
    ["Skin Strengths", text.doing_well],
    ["Areas to Improve", text.needs_attention],
    ["Weekly Skin Goals", text.goal],
    ["Skin Care Cautions", text.avoid],
  ];
  const lines = entries.flatMap(([label, t]) => (t?.trim() ? [{ label, text: t.trim() }] : []));
  const intro = text.intro?.trim() ?? "";
  return intro || lines.length ? { intro, lines } : null;
}

export function isFirstLookText(v: unknown): v is FirstLookText {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return FIELDS.every(([k]) => typeof o[k] === "string" && (o[k] as string).trim().length > 0);
}
