/**
 * Web-only: the saved lines for a report, saving them first if an older report has none yet.
 */
import { freezeKaiReportLines, type FrozenReportLines, type KaiReportSnapshot } from "@/src/lib/report/kaiReportSnapshot";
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
  firstName?: unknown;
  move?: Parameters<typeof computeFrozenLines>[0]["move"];
}): Promise<FrozenReportLines | null> {
  if (args.cached?.frozen) return args.cached.frozen;
  // A report that is about to be rebuilt freezes its lines when the new one is written.
  if (!args.cached || args.cached.stale || !args.llm) return null;
  const frozen = computeFrozenLines(args);
  if (!frozen) return null;
  await freezeKaiReportLines(args.userId, args.scanId, frozen).catch(() => undefined);
  return frozen;
}
