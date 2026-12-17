/**
 * Web-only: the saved lines for a report, saving them first if an older report has none yet.
 */
import { freezeKaiReportLines, mergeFrozen, type FrozenReportLines, type KaiReportSnapshot } from "@/src/lib/report/kaiReportSnapshot";
import { computeFrozenLines } from "@/src/lib/report/frozenLines";

export async function frozenLinesFor(args: {
  userId: string;
  scanId: number;
  cached: KaiReportSnapshot | null;
  llm: Parameters<typeof computeFrozenLines>[0]["llm"];
  scores: unknown;
  concern: unknown;
  age: unknown;
  acneScarScore: unknown;
  paramRows?: Array<{ key: string; score100: number }>;
  firstName?: unknown;
  move?: Parameters<typeof computeFrozenLines>[0]["move"];
}): Promise<FrozenReportLines | null> {
  const saved = args.cached?.frozen;
  if (saved?.headline && saved.findings) return saved;
  // A report that is about to be rebuilt freezes its lines when the new one is written.
  if (!args.cached || args.cached.stale || !args.llm) return saved ?? null;
  const fresh = computeFrozenLines(args);
  if (!fresh) return saved ?? null;
  const merged = mergeFrozen(saved, fresh);
  await freezeKaiReportLines(args.userId, args.scanId, merged).catch(() => undefined);
  return merged;
}
