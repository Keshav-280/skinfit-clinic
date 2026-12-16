/**
 * The text of a machine report that the doctor may correct before it is sent. Pure module, used by
 * the staff screen and, to check what came back, by the server.
 */
import type { KaiReportContent } from "@/src/lib/sdetectReport/aiReport";
import type { GlanceLine } from "@/src/lib/medixora/glance";
import { withoutDeviceName } from "@/src/lib/clinicDeviceReportKind";

export type ReportEdits = {
  age: string;
  gender: string;
  skinTypeCode: string;
  skinTypePlain: string;
  skinTypeSummary: string;
  overallScore: number;
  observations: Array<{ title: string; commentary: string; score: number }>;
  insight: string;
  glance: GlanceLine[];
};

export function editsFromContent(
  content: KaiReportContent,
  customer: { age: string; gender: string }
): ReportEdits {
  return {
    age: customer.age,
    gender: customer.gender,
    skinTypeCode: content.skinTypeCode,
    skinTypePlain: content.skinTypePlain,
    skinTypeSummary: content.skinTypeSummary,
    overallScore: content.kaiScore,
    observations: content.observations.map((o) => ({ title: o.title, commentary: o.commentary, score: o.score })),
    insight: content.insight,
    glance: content.glance ?? [],
  };
}

/** Plain characters the PDF can print, trimmed to a safe length. Line breaks are kept. */
function text(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return withoutDeviceName(
    v
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, "-")
      .replace(/\r/g, "")
      .replace(/[^\n\x20-\x7E\xA0-\xFF]/g, "")
  )
    .trim()
    .slice(0, max);
}
const score = (v: unknown) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
};

/** Rebuilds edits from what the browser sent; null when it is not a set of edits. */
export function cleanEdits(raw: unknown): ReportEdits | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  if (!Array.isArray(e.observations) || !Array.isArray(e.glance)) return null;
  const rows = (v: unknown[]) => v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object");
  return {
    age: text(e.age, 3),
    gender: text(e.gender, 16),
    skinTypeCode: text(e.skinTypeCode, 8).toUpperCase(),
    skinTypePlain: text(e.skinTypePlain, 120),
    skinTypeSummary: text(e.skinTypeSummary, 220),
    overallScore: score(e.overallScore),
    observations: rows(e.observations).slice(0, 3).map((o) => ({
      title: text(o.title, 60),
      commentary: text(o.commentary, 300),
      score: score(o.score),
    })),
    insight: text(e.insight, 650),
    glance: rows(e.glance)
      .slice(0, 6)
      .map((g) => ({ label: text(g.label, 40), text: text(g.text, 600) }))
      .filter((g) => g.label && g.text),
  };
}
