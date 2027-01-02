import { describe, expect, it } from "vitest";
import { fitCuts, instantGrades, modelOnly, spreadCuts, worstGap, type Fitted } from "./instant";

const fitted: Fitted = { acne: [1.5, 2.5, 3.5], pigmentation: [1.5, 2.5, 3.5], ageing: [1.5, 2.5, 3.5] };

describe("instant grades", () => {
  it("fits cut-offs that reproduce clean data", () => {
    expect(fitCuts([1, 2, 3, 4].map((score, grade) => ({ score, grade })))).toEqual([1.5, 2.5, 3.5]);
  });

  it("lets every concern the model or face areas read use A to D", () => {
    for (const score of [1, 5]) {
      const g = instantGrades({ active_acne: score, pigmentation_model: score }, fitted, {}).marks;
      expect(g.acne).toBe(score === 1 ? "A" : "D");
      expect(g.pigmentation).toBe(score === 1 ? "A" : "D");
    }
    for (const [grade, letter] of [[0, "A"], [3, "D"]] as const) {
      const g = instantGrades({}, fitted, {}, { pigmentation: grade, under_eye: grade, ageing: grade, scars: grade }).marks;
      expect([g.pigmentation, g.under_eye, g.ageing, g.scars]).toEqual([letter, letter, letter, letter]);
    }
  });

  it("hands out grades as often as the hand grades do, even from weak scores", () => {
    const items = [0, 0, 1, 1, 2, 2, 3, 3].map((grade, i) => ({ score: 2 + i / 100, grade }));
    const cuts = spreadCuts(items);
    const said = items.map((i) => cuts.filter((c) => i.score > c).length);
    expect(said).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it("grades ageing by age when the face areas are not read", () => {
    const old = { wrinkle_severity: 5, sagging_volume: 5 };
    expect(instantGrades(old, fitted, { age: 22 }).marks.ageing).toBe("B");
    expect(instantGrades({}, fitted, { age: 22 }).marks.ageing).toBe("A");
    expect(instantGrades({}, fitted, { age: 35 }).marks.ageing).toBe("B");
    expect(instantGrades(old, fitted, { age: 60 }).marks.ageing).toBe("C");
    expect(instantGrades(old, fitted, {}).marks.ageing).toBe("D");
  });

  it("reads the model alone once there are enough hand grades, and measures the gap", () => {
    const graded = Array.from({ length: 40 }, (_, i) => ({ staff: { scars: "ABCD"[i % 4] as "A" }, scores: { acne_scars: 1 + (i % 4) } }));
    expect(modelOnly(graded)({ acne_scars: 4 })).toEqual({ scars: "D" });
    expect(modelOnly(graded.slice(0, 5))({ acne_scars: 4 })).toEqual({});
    expect(worstGap({ acne: "A", scars: "B" }, { acne: "D", scars: "B" })).toBe(3);
  });

  it("does not call a concern clear when the patient chose it", () => {
    expect(instantGrades({}, fitted, { age: 22, concerns: ["ageing"] }).marks.ageing).toBe("B");
    const pig = instantGrades({ pigmentation_model: 1 }, fitted, { concerns: ["pigmentation"], severity: "severe" });
    expect(pig.marks.pigmentation).toBe("C");
    expect(pig.from.pigmentation).toBe("their answer");
  });
});
