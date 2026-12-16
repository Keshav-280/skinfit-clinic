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
  { key: "sagging_volume", words: "firmness", pattern: /\b(firmness|elasticity|sagging|collagen|volume)\b/i },
] as const;

/** Patients below this age do not take wrinkle treatment: wrinkles are never put to them as a problem. */
export const WRINKLE_CONCERN_AGE = 35;
export const isUnderWrinkleAge = (age: unknown): boolean =>
  typeof age === "number" && age > 0 && age < WRINKLE_CONCERN_AGE;
export const WRINKLE_WORDS = /\b(wrinkles?|fine lines?|(forehead|smile|frown|expression) lines?|crow'?s[- ]?feet)\b/i;

/**
 * Early pigmentation in a young patient gets the founder's own wording, not the AI's.
 * "Early" is read from the model's pigmentation value (higher is better skin): present, not heavy.
 */
export const EARLY_PIGMENTATION_AGE = 30;
export const EARLY_PIGMENTATION_RANGE = { from: 50, below: 80 } as const;
export const EARLY_PIGMENTATION_LINE =
  "A little early pigmentation is showing. It is at a starting stage and very treatable right now, so this is a good time to take a treatment at the clinic. Left alone, it may increase in future.";
export const PIGMENTATION_WORDS = /\b(dark spots?|pigment\w*|uneven (tone|skin))\b/i;
export const hasEarlyPigmentation = (age: unknown, value: unknown): boolean =>
  typeof age === "number" &&
  age > 0 &&
  age < EARLY_PIGMENTATION_AGE &&
  typeof value === "number" &&
  value >= EARLY_PIGMENTATION_RANGE.from &&
  value < EARLY_PIGMENTATION_RANGE.below;

/** A young patient whose under-eye reading is clearly poor: the founder's wording about losing fat under the eyes. */
export const UNDER_EYE_AGE = 30;
export const UNDER_EYE_POOR_BELOW = 50;
export const UNDER_EYE_LINE =
  "Your under-eye area needs care. It is stable for now. As we grow older we usually lose some fat there, so it can look more hollow in future and become a problem.";
export const UNDER_EYE_WORDS = /\b(under-?eyes?|dark circles?)\b/i;
export const hasYoungUnderEyeConcern = (age: unknown, value: unknown): boolean =>
  typeof age === "number" && age > 0 && age < UNDER_EYE_AGE && typeof value === "number" && value < UNDER_EYE_POOR_BELOW;

/** Words that can read as either good or bad ("strongest" was read as "worst"). */
export const UNCLEAR_WORDS = /\b(strong|stronger|strongest|strength|strengths|weak|weaker|weakest)\b/i;

/** The founder's wording, so nobody has to guess whether a line is good news or bad. */
export const GOOD_PHRASES = /(area of strength|concerns? (is|are) minimal)/i;
export const CARE_PHRASES = /(biggest opportunity|key area to focus)/i;

export const GOAL_LINES = { min: 3, max: 4 } as const;

/** Shown when no personal advice could be written: the basic routine, with the reason for each step. */
export const ROUTINE_FALLBACK: readonly string[] = [
  "Cleanser: wash your face gently every morning and night, so dirt, oil and sunscreen do not stay in your pores.",
  "Toner: use a gentle, alcohol-free toner after washing, to refresh your skin and get it ready for the next step.",
  "Moisturiser: apply it every day, even if your skin is oily, to help keep its outer layer healthy.",
  "Sunscreen: wear it every morning and apply it again outdoors, because sun is a main cause of tanning and dark spots.",
];
export const routineFallbackGlance = (): ReportGlance => ({
  intro: "",
  lines: [{ label: "Weekly Skin Goals", text: ROUTINE_FALLBACK.join("\n") }],
});

export type FixedWording = { earlyPigmentation?: boolean; youngUnderEye?: boolean };

/** Adds the fixed wordings to "Areas to Improve", after the AI's own text has been checked. */
export const withFixedWording = (text: FirstLookText, which: FixedWording): FirstLookText => ({
  ...text,
  needs_attention: [
    text.needs_attention.trim(),
    which.earlyPigmentation ? EARLY_PIGMENTATION_LINE : "",
    which.youngUnderEye ? UNDER_EYE_LINE : "",
  ]
    .filter(Boolean)
    .join(" "),
});

export type Standing = "strongest" | "in between" | "needs the most care";

export type AreaStanding = { key: FirstLookArea["key"]; words: string; standing: Standing };

/**
 * Where each area stands compared with the patient's other areas, from the model's own reading
 * (higher is better skin). Only the order is used; no number leaves this function.
 */
export function standingsFromValues(
  values: Partial<Record<FirstLookArea["key"], number>>,
  opts: { underWrinkleAge?: boolean; earlyPigmentation?: boolean; youngUnderEye?: boolean } = {}
): AreaStanding[] {
  const known = FIRST_LOOK_AREAS.flatMap((a) => {
    // Early pigmentation has its own fixed wording, so the AI is not asked about it.
    if (opts.earlyPigmentation && a.key === "pigmentation") return [];
    if (opts.youngUnderEye && a.key === "under_eye") return [];
    // Below the age line wrinkles always rank as a strength, whatever the model read.
    const v =
      opts.underWrinkleAge && a.key === "wrinkles" && typeof values[a.key] === "number"
        ? Number.MAX_SAFE_INTEGER
        : values[a.key];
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
  /** Numbered top three areas, decided by code, never by the AI. */
  priorities?: string;
  /** Three or four weekly goals, one per line. */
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
  ["avoid", "avoid", 4, 30],
];

/** What code can check exactly. An empty list means the text may go to the AI checker. */
export function checkFirstLook(
  text: FirstLookText,
  standings: AreaStanding[],
  opts: { underWrinkleAge?: boolean; earlyPigmentation?: boolean; youngUnderEye?: boolean } = {}
): string[] {
  const problems: string[] = [];
  const goals = (text.goal ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (goals.length < GOAL_LINES.min || goals.length > GOAL_LINES.max) {
    problems.push(`goals must be ${GOAL_LINES.min} to ${GOAL_LINES.max} separate lines (there are ${goals.length}).`);
  }
  for (const line of goals) {
    const n = WORDS(line);
    if (n < 8 || n > 30) problems.push(`each goal line must be 8 to 30 words (one is ${n}).`);
    if (/\d/.test(line)) problems.push("goals must not contain any digit.");
    if (BANNED.test(line)) problems.push("a goal uses a word that is not allowed (score, points, grade, declined, trending, baseline, parameter, diagnosis).");
    if (/!|\u2014|\u2013/.test(line) || EMOJI.test(line)) problems.push("goals must not have exclamation marks, emojis or long dashes.");
    if (!/[.?]$/.test(line)) problems.push("each goal line must be a finished sentence ending in a full stop.");
  }
  if (!GOOD_PHRASES.test(text.doing_well ?? "")) {
    problems.push('doing_well must use "area of strength" or "concerns are minimal".');
  }
  if (!CARE_PHRASES.test(text.needs_attention ?? "")) {
    problems.push('needs_attention must use "biggest opportunity" or "key area to focus".');
  }
  for (const key of ["intro", "doing_well", "needs_attention", "goal", "avoid"] as const) {
    if (UNCLEAR_WORDS.test((text[key] ?? "").replace(/areas? of strength/gi, ""))) {
      problems.push(`${key} uses "strong" or "weak": say "an area of strength" or "the key area to focus on".`);
    }
  }
  // The weekly goals may help these areas; the other lines leave them to the fixed wording.
  for (const key of ["intro", "doing_well", "needs_attention", "avoid"] as const) {
    if (opts.youngUnderEye && UNDER_EYE_WORDS.test(text[key] ?? "")) {
      problems.push(`${key} must not mention the under-eye area or dark circles: that is written separately.`);
    }
  }
  if (opts.earlyPigmentation) {
    for (const key of ["intro", "doing_well", "needs_attention", "avoid"] as const) {
      if (PIGMENTATION_WORDS.test(text[key] ?? "")) {
        problems.push(`${key} must not mention dark spots or pigmentation: that is written separately.`);
      }
    }
  }
  if (opts.underWrinkleAge) {
    for (const key of ["intro", "needs_attention", "goal", "avoid"] as const) {
      if (WRINKLE_WORDS.test(text[key] ?? "")) {
        problems.push(`${key} must not mention wrinkles or fine lines: this patient is under ${WRINKLE_CONCERN_AGE}.`);
      }
    }
  }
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
    ["Your Priorities", text.priorities ?? ""],
    ["What Looks Good", text.doing_well],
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
  return [...FIELDS.map(([k]) => k), "goal"].every((k) => typeof o[k] === "string" && (o[k] as string).trim().length > 0);
}
