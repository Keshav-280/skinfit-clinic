/**
 * The labelled summary at the top of a report. The greeting is the AI's own checked text. When the
 * clinic's staff have scored the scan, every advice line comes from the clinic's advice table
 * (adviceLibrary.ts), so the same results always read the same. Without staff scores the AI's
 * own lines are shown, as before. Pure module.
 */
import type { GeneratedGlance } from "@/src/lib/report/generateReportContent";
import type { WeekMove } from "@/src/lib/report/weekMove";
import { buildAdvice } from "@/src/lib/report/adviceLibrary";
import { pickPriorities, priorityLines } from "@/src/lib/report/priorities";
import { SKIN_CAUTIONS, type CautionArea } from "@/src/lib/report/skinCautions";

export type ReportGlance = {
  intro: string;
  /** What changed since the last scan, built by code; shown in red for a drop, green for a rise. */
  move?: WeekMove | null;
  lines: Array<{ label: string; text: string }>;
};

type Llm = {
  summary?: string;
  glance?: GeneratedGlance;
  actions?: Array<string | { title?: string }>;
} | null;

const AREA_NAMES: Record<string, string> = {
  active_acne: "Breakouts",
  acne_scar: "Acne marks",
  pigmentation: "Dark spots",
  wrinkles: "Fine lines",
  sagging_volume: "Firmness",
};
const FACE_PARTS = new Set(["forehead", "cheeks", "nose", "around the mouth", "chin and jaw"]);

/** How each area is referred to in the "Areas to Improve" sentence. */
const AREA_WORDS: Record<string, RegExp> = {
  active_acne: /\b(breakouts?|pimples?|active acne)\b/i,
  acne_scar: /\b(acne marks?|scars?)\b/i,
  pigmentation: /\b(dark spots?|uneven)\b/i,
  wrinkles: /\b(fine lines?|wrinkles?)\b/i,
  sagging_volume: /\b(firmness|elasticity|sagging)\b/i,
};

/**
 * "Breakouts: cheeks, chin and jaw." from the stored staff marks, for the one area the
 * "Areas to Improve" line names. Empty if that area is not named or was not marked.
 */
export function whereLine(scores: unknown, needsAttention: string | undefined): string {
  const where = (scores as { staffReview?: { where?: Record<string, unknown> } } | null)?.staffReview?.where;
  if (!where || typeof where !== "object" || !needsAttention) return "";
  return Object.entries(AREA_NAMES)
    .filter(([key]) => AREA_WORDS[key]!.test(needsAttention))
    .flatMap(([key, name]) => {
      const raw = where[key];
      const parts = Array.isArray(raw) ? raw.filter((p): p is string => FACE_PARTS.has(p as string)) : [];
      return parts.length ? [`${name}: ${parts.join(", ")}.`] : [];
    })
    .join(" ");
}

/** The top three areas from the staff's scores; empty when the scan has none. */
function staffPriorities(scores: unknown, concern: unknown, age: unknown): CautionArea[] {
  const staff = (scores as { staffReview?: { scores?: Record<string, unknown> } } | null)?.staffReview?.scores;
  const underAge = typeof age === "number" && age > 0 && age < 35;
  return pickPriorities(staff, concern, underAge ? ["wrinkles"] : []);
}

/** The first two sentences: the greeting and what happened to their concern. */
const opening = (summary: string) =>
  (summary.trim().match(/[^.!?]+[.!?]+/g) ?? []).slice(0, 2).join("").trim();

/** The greeting alone: "Hi Asha." */
const greeting = (firstName: unknown, summary: string) =>
  typeof firstName === "string" && /^[\p{L}'-]{1,24}$/u.test(firstName.trim())
    ? `Hi ${firstName.trim()}.`
    : ((summary.trim().match(/[^.!?]+[.!?]+/) ?? [""])[0]!.match(/^\s*(hi|hello|hey)\b/i) ? opening(summary).split(/(?<=[.!?])\s/)[0]! : "");

export function buildGlance(input: {
  llm: Llm;
  scores: unknown;
  concern?: unknown;
  age?: unknown;
  /** Update reports: what moved since the last scan. Undefined means not worked out (the AI's opening is used). */
  move?: WeekMove | null;
  firstName?: unknown;
}): ReportGlance | null {
  const { llm } = input;
  const staff = (input.scores as { staffReview?: { scores?: Record<string, unknown> } } | null)?.staffReview?.scores;
  const advice = buildAdvice({ values: staff, concern: input.concern, age: input.age });
  if (!llm && !advice) return null;
  const intro = input.move === undefined ? opening(llm?.summary ?? "") : greeting(input.firstName, llm?.summary ?? "");
  const move = input.move ?? undefined;
  if (advice) {
    const entries: Array<[string, string]> = [
      ["Your Priorities", priorityLines(advice.priorities)],
      ["What Looks Good", advice.doingWell],
      ["Areas to Improve", advice.needsAttention],
      ["Focus Areas", whereLine(input.scores, advice.needsAttention)],
      ["Weekly Skin Goals", advice.goals],
      ["Skin Care Cautions", advice.caution],
    ];
    return { intro, move, lines: entries.flatMap(([label, text]) => (text.trim() ? [{ label, text: text.trim() }] : [])) };
  }
  const goals = (llm?.actions ?? [])
    .slice(0, 4)
    .map((a) => (typeof a === "string" ? a : a?.title ?? "").trim())
    .filter(Boolean)
    .join("\n");
  const priorities = staffPriorities(input.scores, input.concern, input.age);
  const entries: Array<[string, string | undefined]> = [
    ["Your Priorities", priorityLines(priorities)],
    ["What Looks Good", llm?.glance?.doing_well],
    ["Areas to Improve", llm?.glance?.needs_attention],
    ["Focus Areas", whereLine(input.scores, llm?.glance?.needs_attention)],
    ["Weekly Skin Goals", goals],
    ["Skin Care Cautions", priorities[0] ? SKIN_CAUTIONS[priorities[0]] : llm?.glance?.avoid],
  ];
  const lines = entries.flatMap(([label, text]) => (text?.trim() ? [{ label, text: text.trim() }] : []));
  return intro || move || lines.length ? { intro, move, lines } : null;
}
