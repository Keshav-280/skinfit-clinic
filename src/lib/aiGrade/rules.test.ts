import { describe, expect, it } from "vitest";
import { agreement, readAnswer } from "@/src/lib/aiGrade/rules";

describe("AI grades", () => {
  it("keeps only real grades", () => {
    expect(readAnswer({ acne: "B", pigmentation: "E", scars: "X", note: " few spots " })).toEqual({ marks: { acne: "B", scars: "X" }, note: "few spots" });
    expect(readAnswer({ acne: "mild" })).toBeNull();
    expect(readAnswer(null)).toBeNull();
  });
  it("compares with staff, leaving out what could not be told", () => {
    const [acne, , , , scars] = agreement([
      { marks: { acne: "B", scars: "X" }, staff: { acne: "B", scars: "C" } },
      { marks: { acne: "A" }, staff: { acne: "D" } },
      { marks: { acne: "C" }, staff: { acne: "D" } },
    ]);
    expect(acne).toMatchObject({ photos: 3, same: 1, withinOne: 2, severe: 2, severeMissed: 1 });
    expect(scars.photos).toBe(0);
  });
});
