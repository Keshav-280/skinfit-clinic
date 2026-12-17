import { and, eq } from "drizzle-orm";
import { db as defaultDb } from "@/src/db/client";
import type { AppDatabase } from "@/src/db/database-types";
import { scans } from "@/src/db/schema";
import type { SkinTypeCode } from "@/src/lib/report/priorities";
import type { ReportGlance } from "@/src/lib/report/reportGlance";
import type {
  GeneratedInitialReport,
  GeneratedUpdateReport,
} from "@/src/lib/report/generateReportContent";

export type KaiReportKind = "initial" | "update";

/**
 * Patient scores moved from 0-10 to 0-100. Snapshots written before that carry "6/10" wording,
 * so they are treated as stale and regenerate once on the next view.
 */
export const KAI_REPORT_SCORE_SCALE = 100;

/**
 * The lines the code works out from the staff scores and the profile (priorities, goals, cautions,
 * skin type). Saved with the report so a later change to the profile never rewrites a released report.
 */
export type FrozenReportLines = {
  glance: ReportGlance | null;
  skinType: SkinTypeCode | null;
  /** The report's headline, chosen by code from the staff scores. */
  headline?: string;
  /** The note under each score, by report key. */
  findings?: Record<string, string>;
};

export type KaiReportSnapshot = {
  /** Saved once, when the report was written or first opened after staff scored it. */
  frozen?: FrozenReportLines;
  /** True when saved under an older comparison rule: still shown, and rebuilt in the background. */
  stale?: boolean;
  kind: KaiReportKind;
  generatedAt: string;
  aiUnavailable: boolean;
  report: GeneratedInitialReport | GeneratedUpdateReport;
  /** Score scale the narrative was written for; absent on pre-0-100 snapshots. */
  scoreScale?: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function readKaiReportSnapshot(
  scores: unknown,
  opts?: { allowStale?: boolean }
): KaiReportSnapshot | null {
  if (!isRecord(scores)) return null;
  const raw = scores.kaiReportSnapshot;
  if (!isRecord(raw)) return null;
  if (raw.kind !== "initial" && raw.kind !== "update") return null;
  if (!isRecord(raw.report)) return null;
  if (raw.scoreScale !== KAI_REPORT_SCORE_SCALE) return null;
  // Reports saved before the strict last-scan comparison used a different movement rule. They are
  // still shown (never make the patient wait) and rebuilt in the background.
  const stale = raw.comparison !== "last_scan_only";
  if (stale && !opts?.allowStale) return null;
  return {
    stale,
    frozen: isRecord(raw.frozen) ? (raw.frozen as FrozenReportLines) : undefined,
    kind: raw.kind,
    generatedAt:
      typeof raw.generatedAt === "string" ? raw.generatedAt : new Date().toISOString(),
    aiUnavailable: raw.aiUnavailable === true,
    report: raw.report as GeneratedInitialReport | GeneratedUpdateReport,
  };
}

export async function writeKaiReportSnapshot(
  userId: string,
  scanId: number,
  snapshot: KaiReportSnapshot,
  database: AppDatabase = defaultDb
): Promise<void> {
  const row = await database.query.scans.findFirst({
    where: and(eq(scans.id, scanId), eq(scans.userId, userId)),
    columns: { scores: true },
  });
  const current = isRecord(row?.scores) ? { ...row.scores } : {};
  (current as Record<string, unknown>).kaiReportSnapshot = {
    ...snapshot,
    scoreScale: KAI_REPORT_SCORE_SCALE,
    comparison: "last_scan_only",
  };
  await database
    .update(scans)
    .set({ scores: current })
    .where(and(eq(scans.id, scanId), eq(scans.userId, userId)));
}

/** What is already saved wins over what was just worked out; only missing pieces are filled in. */
export function mergeFrozen(saved: FrozenReportLines | undefined, fresh: FrozenReportLines): FrozenReportLines {
  const kept = Object.fromEntries(Object.entries(saved ?? {}).filter(([, v]) => v !== undefined));
  return { ...fresh, ...kept };
}

/** Saves the frozen lines on a report, filling in only what an earlier save left out. */
export async function freezeKaiReportLines(
  userId: string,
  scanId: number,
  frozen: FrozenReportLines,
  database: AppDatabase = defaultDb
): Promise<void> {
  const row = await database.query.scans.findFirst({
    where: and(eq(scans.id, scanId), eq(scans.userId, userId)),
    columns: { scores: true },
  });
  const current: Record<string, unknown> = isRecord(row?.scores) ? { ...row.scores } : {};
  const snapshot = current.kaiReportSnapshot;
  if (!isRecord(snapshot)) return;
  const saved = isRecord(snapshot.frozen) ? (snapshot.frozen as FrozenReportLines) : undefined;
  if (saved?.headline && saved.findings) return;
  current.kaiReportSnapshot = { ...snapshot, frozen: mergeFrozen(saved, frozen) };
  await database
    .update(scans)
    .set({ scores: current })
    .where(and(eq(scans.id, scanId), eq(scans.userId, userId)));
}
