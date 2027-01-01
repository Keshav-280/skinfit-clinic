import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { areaGrades, type AreaModel } from "./area";
import { instantGrades } from "./instant";

const model: AreaModel = { concerns: { under_eye: { head: "cls", areas: ["eye"], mu: [0, 0], sd: [1, 1], w: [1, 1], bias: 0, cuts: [0.5, 1.5, 2.5] } } };
const crop = (v: number) => ({ mean: [v], cls: [v] });

describe("face-area grades", () => {
  it("averages the two sides and counts the cut-offs passed", () => {
    // two numbers, each the average of 1 and 3: (2 + 2) / sqrt(2) = 2.83
    expect(areaGrades({ eye_r: crop(1), eye_l: crop(3) }, model)).toEqual({ under_eye: 3 });
    expect(areaGrades({ eye_r: crop(1) }, model)).toEqual({});
  });

  it("never shows D for the areas read this way, and never A for scars or pigmentation", () => {
    const high = instantGrades({}, {}, { age: 22 }, { under_eye: 3, ageing: 3, scars: 3, pigmentation: 3 }).marks;
    expect([high.under_eye, high.ageing, high.scars, high.pigmentation]).toEqual(["C", "C", "C", "C"]);
    const low = instantGrades({}, {}, {}, { under_eye: 0, ageing: 0, scars: 0, pigmentation: 0 }).marks;
    expect([low.under_eye, low.ageing, low.scars, low.pigmentation]).toEqual(["A", "A", "B", "B"]);
  });

  it("cuts new photos exactly as the training pictures were cut", () => {
    const part = (file: string, end: string) => {
      const text = readFileSync(file, "utf8").replace(/\r/g, "");
      return text.slice(text.indexOf("def boxes(pts):"), text.indexOf(end)).trim();
    };
    expect(part("services/acne-detector-v1/api/face_areas.py", "_mesh = None")).toBe(part("scripts/area/crop.py", "def main():"));
  });
});
