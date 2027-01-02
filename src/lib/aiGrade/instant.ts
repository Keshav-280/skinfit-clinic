import type { AreaGrades } from "@/src/lib/aiGrade/area";
import { CONCERNS, type Marks } from "@/src/lib/grading/rules";

/**
 * A first grade to show at once, before staff have scored a scan. It is meant to be believable rather
 * than exact. Every concern may use A to D, handed out about as often as in the hand grades (founder,
 * 2 January 2027). Pure.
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

/** Cut-offs that hand out A to D about as often as the hand grades do. */
export function spreadCuts(items: Array<{ score: number; grade: number }>): Cuts {
  const scores = items.map((i) => i.score).sort((a, b) => a - b);
  const cut = (level: number) => {
    const below = items.filter((i) => i.grade <= level).length;
    if (below <= 0) return -Infinity;
    return below >= scores.length ? Infinity : (scores[below - 1]! + scores[below]!) / 2;
  };
  return [cut(0), cut(1), cut(2)];
}

const gradeFor = (score: number | null, cuts: Cuts | undefined) => (score === null || !cuts ? null : cuts.filter((c) => score > c).length);
const A = 0, B = 1, C = 2;

/**
 * `area` holds the grades read from close views of the face areas; where there is one it replaces
 * the stand-in rule.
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
  grade.pigmentation = pig !== null ? [pig, "model"] : [B, "default"];

  grade.under_eye = age !== null && age >= 40 ? [C, "age"] : [B, "default"];

  const wrinkles = read("ageing");
  if (age !== null) {
    let g = age < 30 ? A : age < 45 ? B : C;
    // the model may move a young face up one step, never further
    if (g === A && wrinkles !== null && wrinkles >= C) g = B;
    grade.ageing = [g, g === B && age < 30 ? "age and model" : "age"];
  } else grade.ageing = wrinkles !== null ? [wrinkles, "model"] : [B, "default"];

  grade.scars = grade.acne[0] >= C ? [C, "acne grade"] : [B, "default"];

  for (const [key] of CONCERNS) if (area[key] !== undefined) grade[key] = [area[key]!, "face areas"];

  // what the patient told us is never contradicted outright
  if (saysStrong("pigmentation") && grade.pigmentation![0] < C) grade.pigmentation = [C, "their answer"];
  if (grade.ageing![0] === A && concerns.includes("ageing")) grade.ageing = [B, "their answer"];

  const marks: Marks = {}, from: Record<string, string> = {};
  for (const [key] of CONCERNS) {
    const [g, why] = grade[key]!;
    marks[key] = LETTERS[g];
    from[key] = why;
  }
  return { marks, from };
}
