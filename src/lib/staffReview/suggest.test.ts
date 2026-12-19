import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sanitizeSuggestion } from "@/src/lib/staffReview/model";

type Suggestion = { score: number; count: number; area: number; faceSet: boolean; rough: boolean } | null;
type Api = { suggest: (area: string, shapes: unknown[], sizes: unknown, faces?: unknown) => Suggestion };

const root: { SkinSuggest?: Api } = {};
new Function("window", readFileSync("public/skin-review-suggest.js", "utf8"))(root);
const { suggest } = root.SkinSuggest!;

const sizes = { front: { w: 900, h: 1200 }, left: { w: 900, h: 1200 } };
const spot = (view: string, cx = 0.5, r = 0.01) => ({ view, type: "circle", cx, cy: 0.5, r });
const spots = (n: number) => Array.from({ length: n }, (_, i) => spot("front", 0.3 + i * 0.01));

describe("suggested scores from marks", () => {
  it("never guesses an unmarked area", () => {
    expect(suggest("active_acne", [], sizes)).toBeNull();
  });

  it("scores lower as pimples increase, in the draft grading bands", () => {
    const at = (n: number) => suggest("active_acne", spots(n), sizes)!.score;
    expect(at(1)).toBe(75);
    expect(at(5)).toBeGreaterThanOrEqual(41);
    expect(at(5)).toBeLessThanOrEqual(60);
    expect(at(15)).toBeLessThanOrEqual(40);
    expect(at(30)).toBeLessThanOrEqual(20);
  });

  it("does not count the same spot twice across front and side photos", () => {
    expect(suggest("active_acne", [spot("front"), spot("left")], sizes)!.count).toBe(1);
  });

  it("measures covered area against the drawn face, counting overlaps once", () => {
    const face = { front: { cx: 0.5, cy: 0.5, rx: 0.3, ry: 0.3 } };
    const big = spot("front", 0.5, 0.15);
    const one = suggest("pigmentation", [big], sizes, face)!;
    const two = suggest("pigmentation", [big, big], sizes, face)!;
    expect(one.faceSet).toBe(true);
    expect(two.area).toBe(one.area);
    // radius 135px in an oval of 270px x 360px
    expect(one.area).toBeGreaterThan(17);
    expect(one.area).toBeLessThan(21);
  });

  it("keeps only whole scores from 1 to 100 when saved", () => {
    expect(sanitizeSuggestion({ rules: "v1", scores: { active_acne: 40, wrinkles: 500, x: 1 } })).toEqual({
      rules: "v1",
      faceSet: false,
      scores: { active_acne: 40 },
    });
    expect(sanitizeSuggestion(null)).toBeNull();
  });
});
