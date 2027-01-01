import type { AreaGrades } from "@/src/lib/aiGrade/area";
import { CONCERNS, type Marks } from "@/src/lib/grading/rules";

/**
 * A first grade to show at once, before staff have scored a scan. It is meant to be sensible rather
 * than exact: only acne, where the model agrees well with hand grades, may use the whole A to D range.
 * The others stay away from the far ends, so they cannot call a clear face severe or the reverse. Pure.
 */
export type Cuts = [number, number, number];
export type Scores = Record<string, number | null | undefined>;
export type Profile = { age?: number | null; concerns?: string[]; severity?: string | null };
export type Instant = { marks: Marks; from: Record<string, string> };

const LETTERS = ["A", "B", "C", "D"] as const;

const mean = (...v: Array<number | null | undefined>) => {
  const ok = v.filter((x): x is number => typeof x === "number");
  return ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null;
};
export const modelScore = {
  acne: (s: Scores) => mean(s.active_acne),
  pigmentation: (s: Scores) => mean(s.pigmentation_model ?? s.pigmentation),
  ageing: (s: Scores) => mean(s.wrinkle_severity ?? s.wrinkles, s.sagging_volume),
};
export type Fitted = Partial<Record<keyof typeof modelScore, Cuts>>;

/* the model on its own, for all five, so it can be set beside the hand grades */
const OWN: Record<string, (s: Scores) => number | null> = { ...modelScore, under_eye: (s) => mean(s.under_eye), scars: (s) => mean(s.acne_scars) };

/** What the model alone says for each concern, with cut-offs learned from the hand grades. */
export function modelOnly(graded: Array<{ staff: Marks; scores: Scores }>): (scores: Scores) => Marks {
  const cuts: Record<string, Cuts> = {};
  for (const [key, read] of Object.entries(OWN)) {
    const items = graded
      .map((g) => ({ score: read(g.scores), grade: "ABCD".indexOf(g.staff[key as keyof Marks] ?? "-") }))
      .filter((i): i is { score: number; grade: number } => i.score !== null && i.grade >= 0);
    if (items.length >= 30) cuts[key] = fitCuts(items);
  }
  return (scores) => {
    const marks: Marks = {};
    for (const [key] of CONCERNS) {
      const score = OWN[key]?.(scores) ?? null;
      if (score !== null && cuts[key]) marks[key] = LETTERS[cuts[key].filter((c) => score > c).length];
    }
    return marks;
  };
}

/** The most grade steps between two sets of grades, over the concerns both give. */
export function worstGap(a: Marks, b: Marks): number {
  let worst = 0;
  for (const [key] of CONCERNS) {
    const x = "ABCD".indexOf(a[key] ?? "-"), y = "ABCD".indexOf(b[key] ?? "-");
    if (x >= 0 && y >= 0) worst = Math.max(worst, Math.abs(x - y));
  }
  return worst;
}

/** Three ordered score cut-offs that leave the fewest grade steps of error against the hand grades. */
export function fitCuts(items: Array<{ score: number; grade: number }>): Cuts {
  const groups: Array<{ score: number; grades: number[] }> = [];
  for (const it of [...items].sort((a, b) => a.score - b.score)) {
    const last = groups[groups.length - 1];
    if (last && last.score === it.score) last.grades.push(it.grade);
    else groups.push({ score: it.score, grades: [it.grade] });
  }
  const back: number[][] = [];
  let cost = [0, 0, 0, 0];
  groups.forEach((group, i) => {
    let best = 0;
    const next: number[] = [], from: number[] = [];
    for (let g = 0; g < 4; g++) {
      if (i && cost[g]! < cost[best]!) best = g;
      from[g] = i ? best : g;
      next[g] = (i ? cost[best]! : 0) + group.grades.reduce((sum, t) => sum + Math.abs(g - t), 0);
    }
    cost = next;
    back.push(from);
  });
  const given: number[] = [];
  let g = cost.indexOf(Math.min(...cost));
  for (let i = groups.length - 1; i >= 0; i--) {
    given[i] = g;
    g = back[i]![g]!;
  }
  const cuts: Cuts = [Infinity, Infinity, Infinity];
  for (let level = 1; level < 4; level++) {
    const i = given.findIndex((x) => x >= level);
    if (i >= 0) cuts[level - 1] = i ? (groups[i - 1]!.score + groups[i]!.score) / 2 : -Infinity;
  }
  return cuts;
}

const gradeFor = (score: number | null, cuts: Cuts | undefined) => (score === null || !cuts ? null : cuts.filter((c) => score > c).length);
const within = (g: number, low: number, high: number) => Math.min(high, Math.max(low, g));
const A = 0, B = 1, C = 2, D = 3;

/**
 * `area` holds the grades read from close views of the face areas. Where there is one it replaces the
 * stand-in rule, still kept away from D (and for scars and pigmentation from A), as there were too few
 * hand grades at the ends to trust it there.
 */
export function instantGrades(scores: Scores, fitted: Fitted, profile: Profile, area: AreaGrades = {}): Instant {
  const concerns = profile.concerns ?? [];
  // the one severity answer is about the first concern chosen
  const saysStrong = (id: string) => concerns[0] === id && (profile.severity === "moderate" || profile.severity === "severe");
  const age = typeof profile.age === "number" && profile.age > 0 ? profile.age : null;
  const read = (k: keyof typeof modelScore) => gradeFor(modelScore[k](scores), fitted[k]);
  const grade: Record<string, [number, string]> = {};

  const acne = read("acne");
  grade.acne = acne !== null ? [acne, "model"] : [saysStrong("acne") ? C : B, "default"];

  const pig = read("pigmentation");
  grade.pigmentation = saysStrong("pigmentation") ? [C, "their answer"] : pig !== null ? [within(pig, B, C), "model"] : [B, "default"];

  grade.under_eye = age !== null && age >= 40 ? [C, "age"] : [B, "default"];

  let ageing: [number, string];
  const wrinkles = read("ageing");
  if (age !== null) {
    let g = age < 30 ? A : age < 45 ? B : C;
    // the model may move a young face up one step, never further
    if (g === A && wrinkles !== null && wrinkles >= C) g = B;
    ageing = [g, g === B && age < 30 ? "age and model" : "age"];
  } else ageing = wrinkles !== null ? [within(wrinkles, A, C), "model"] : [B, "default"];
  if (ageing[0] === A && concerns.includes("ageing")) ageing = [B, "their answer"];
  grade.ageing = ageing;

  grade.scars = grade.acne[0] >= C && grade.acne[0] <= D ? [C, "acne grade"] : [B, "default"];

  const views = "face areas";
  if (area.pigmentation !== undefined && !saysStrong("pigmentation")) grade.pigmentation = [within(area.pigmentation, B, C), views];
  if (area.under_eye !== undefined) grade.under_eye = [within(area.under_eye, A, C), views];
  if (area.scars !== undefined) grade.scars = [within(area.scars, B, C), views];
  if (area.ageing !== undefined)
    grade.ageing = area.ageing === A && concerns.includes("ageing") ? [B, "their answer"] : [within(area.ageing, A, C), views];

  const marks: Marks = {}, from: Record<string, string> = {};
  for (const [key] of CONCERNS) {
    const [g, why] = grade[key]!;
    marks[key] = LETTERS[g];
    from[key] = why;
  }
  return { marks, from };
}
