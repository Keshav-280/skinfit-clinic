/**
 * The one sentence at the top of an update report that says what changed since the last scan.
 * Written by code from the two sets of scores, so it always says "score" (a number out of 100,
 * never a count of pimples) and always shows both numbers. Pure module.
 */
import { MIN_DETECTABLE_CHANGE } from "@/src/lib/scoreChange";
import { bandOf } from "@/src/lib/report/adviceLibrary";

export type WeekMove = {
  text: string;
  /** Red for a drop, green for a rise, none when nothing moved. */
  tone: "down" | "up" | "steady";
  /** A calming line that stays in the normal colour. */
  note?: string;
};

type Row = { key: string; score100: number };

const SCORE_NAME: Record<string, string> = {
  active_acne: "breakout score",
  acne_scars: "acne marks score",
  pigmentation: "dark spots score",
  wrinkles: "fine lines score",
  under_eye: "under-eye score",
  sagging_volume: "firmness score",
};

/**
 * The area that moved most since the last scan. Null when the two photos cannot be compared
 * (nothing may be claimed then). Fine lines are left out for patients under 35.
 */
export function weekMove(opts: {
  current: Row[];
  previous: Row[];
  comparable: boolean;
  skip?: readonly string[];
}): WeekMove | null {
  if (!opts.comparable) return null;
  const moves = opts.current.flatMap((c) => {
    const prev = opts.previous.find((p) => p.key === c.key);
    if (!prev || !SCORE_NAME[c.key] || opts.skip?.includes(c.key)) return [];
    const delta = c.score100 - prev.score100;
    return Math.abs(delta) >= MIN_DETECTABLE_CHANGE ? [{ key: c.key, from: prev.score100, to: c.score100, delta }] : [];
  });
  if (!moves.length) return { text: "Your scores held steady this week.", tone: "steady" };
  // The biggest move; when two are equal a drop is the one to mention.
  moves.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.delta - b.delta);
  const m = moves[0]!;
  const name = SCORE_NAME[m.key]!;
  if (m.delta < 0) {
    return {
      text: `Your ${name} dipped this week, from ${m.from} to ${m.to}.`,
      tone: "down",
      note: bandOf(m.to) >= 4 ? "It is still a good score." : undefined,
    };
  }
  return { text: `Your ${name} went up this week, from ${m.from} to ${m.to}.`, tone: "up" };
}
