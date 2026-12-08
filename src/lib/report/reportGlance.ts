/**
 * The labelled summary at the top of a report. Every sentence is the AI's own checked text; the
 * only value added here is "Where", read from the staff marks. Pure module.
 */
import type { GeneratedGlance } from "@/src/lib/report/generateReportContent";

export type ReportGlance = { intro: string; lines: Array<{ label: string; text: string }> };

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

/** "Breakouts: cheeks, chin and jaw. Dark spots: forehead." from the stored staff review. */
export function whereLine(scores: unknown): string {
  const where = (scores as { staffReview?: { where?: Record<string, unknown> } } | null)?.staffReview?.where;
  if (!where || typeof where !== "object") return "";
  return Object.entries(AREA_NAMES)
    .flatMap(([key, name]) => {
      const raw = where[key];
      const parts = Array.isArray(raw) ? raw.filter((p): p is string => FACE_PARTS.has(p as string)) : [];
      return parts.length ? [`${name}: ${parts.join(", ")}.`] : [];
    })
    .join(" ");
}

/** The first two sentences: the greeting and what happened to their concern. */
const opening = (summary: string) =>
  (summary.trim().match(/[^.!?]+[.!?]+/g) ?? []).slice(0, 2).join("").trim();

export function buildGlance(input: { llm: Llm; scores: unknown }): ReportGlance | null {
  const { llm } = input;
  if (!llm) return null;
  const first = llm.actions?.[0];
  const entries: Array<[string, string | undefined]> = [
    ["Doing well", llm.glance?.doing_well],
    ["Needs attention", llm.glance?.needs_attention],
    ["Where", whereLine(input.scores)],
    ["This week", typeof first === "string" ? first : first?.title],
    ["Avoid", llm.glance?.avoid],
  ];
  const lines = entries.flatMap(([label, text]) => (text?.trim() ? [{ label, text: text.trim() }] : []));
  const intro = opening(llm.summary ?? "");
  return intro || lines.length ? { intro, lines } : null;
}
