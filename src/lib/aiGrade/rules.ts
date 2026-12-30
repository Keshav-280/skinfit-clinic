import { CONCERNS, VALUES, type Marks } from "@/src/lib/grading/rules";

/** What the vision AI is asked, what is accepted back, and how it is compared with staff. Pure. */
export const AI_RULES = `You grade photos of one person's face for a skin clinic in India. The photos are of the same face from different sides: judge from all of them together.
Give each concern a grade: A none, B mild, C moderate, D severe.
Use X when the photos cannot show that concern (hidden, covered, turned away or too blurred). Do not guess.
acne: active acne only (comedones, pustules, nodules). The acne chart's grades 1, 2, 3 and 4 are B, C, D and D; clear skin is A.
pigmentation: colour, depth and spread; one dense patch can raise the grade. Dark or red marks left by acne do NOT count here, they count under acne and scars.
under_eye: count the signs present: pigmentation, hollowness, wrinkles or looseness, puffiness or bags. None is A, one is B, two or a structural change is C, three or more is D.
ageing (wrinkles and volume): A or B firm skin with lines only on expression; C lines that stay at rest, noticeable midface volume loss, jawline less defined; D deep fixed lines, marked volume loss, no defined jawline.
scars: acne scars by how many, how deep and how widespread.
Also give "note": one short sentence on what you saw, for the doctor. No diagnosis and no treatment advice.
Answer with JSON only: {"acne":"A","pigmentation":"A","under_eye":"A","ageing":"A","scars":"A","note":""}`;

/** Only real grades are kept. Null when the answer has none. */
export function readAnswer(raw: unknown): { marks: Marks; note: string } | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const marks: Marks = {};
  for (const [key] of CONCERNS) {
    const v = VALUES.find((x) => x === r[key]);
    if (v) marks[key] = v;
  }
  if (!Object.keys(marks).length) return null;
  return { marks, note: typeof r.note === "string" ? r.note.trim().slice(0, 300) : "" };
}

export type Agreement = { key: string; label: string; photos: number; same: number; withinOne: number; severe: number; severeMissed: number };

/** For each concern: how often the AI matched the staff grade. X is left out, as it says nothing about the skin. */
export function agreement(rows: Array<{ marks: Marks; staff: Marks }>): Agreement[] {
  const order: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };
  return CONCERNS.map(([key, label]) => {
    const out = { key, label, photos: 0, same: 0, withinOne: 0, severe: 0, severeMissed: 0 };
    for (const r of rows) {
      const a = order[r.marks?.[key] ?? ""], s = order[r.staff?.[key] ?? ""];
      if (a === undefined || s === undefined) continue;
      out.photos++;
      if (a === s) out.same++;
      if (Math.abs(a - s) <= 1) out.withinOne++;
      if (s === 3) {
        out.severe++;
        if (a <= 1) out.severeMissed++;
      }
    }
    return out;
  });
}
