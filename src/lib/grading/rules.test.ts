import { describe, expect, it } from "vitest";
import { cleanMarks, graderName, referenceKey, toCsv } from "@/src/lib/grading/rules";

describe("photo grading", () => {
  it("keeps only real grades", () => {
    expect(cleanMarks({ acne: "B", scars: "Z", other: "A", ageing: "X" })).toEqual({ acne: "B", ageing: "X" });
    expect(cleanMarks(null)).toEqual({});
  });
  it("cleans the grader's name", () => {
    expect(graderName(" Dr. Ruby! ")).toBe("drruby");
  });
  it("tells a grading chart from a photo", () => {
    expect(referenceKey("ageing-B.jpeg")).toBe("ageing-B");
    expect(referenceKey("acne.png")).toBe("acne");
    expect(referenceKey("levle0_12.jpg")).toBeNull();
  });
  it("writes a spreadsheet that cannot run formulas", () => {
    expect(toCsv(["a"], [["=1+1"]])).toBe('"a"\n"\'=1+1"\n');
  });
});
