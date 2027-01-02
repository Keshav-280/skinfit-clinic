import { describe, expect, it } from "vitest";
import { gradeGlance, pickGlance } from "./glanceLibrary";
import { glanceLines } from "./goodToKnow";

const text = (g: { lines: Array<{ label: string; text: string }> }, label: string) => g.lines.find((l) => l.label === label)?.text ?? "";

describe("At a glance from the grades", () => {
  it("speaks of two linked concerns in one sentence", () => {
    const g = pickGlance({ acne: "C", pigmentation: "A", under_eye: "A", ageing: "A", scars: "C" }, { age: 24, concerns: ["acne"] })!;
    expect(g.focus).toEqual(["acne", "scars"]);
    expect(text(g, "Areas to Improve")).toMatch(/^Let's calm the breakouts first/);
    expect(text(g, "Areas to Improve").match(/right now/g)).toBeNull();
  });

  it("never puts wrinkles forward as a problem under 35", () => {
    const g = pickGlance({ acne: "A", pigmentation: "A", under_eye: "A", ageing: "D", scars: "A" }, { age: 30, concerns: ["ageing"] })!;
    expect(g.focus).not.toContain("ageing");
  });

  it("keeps the clinic's own wording for patients under 30", () => {
    const g = pickGlance({ acne: "A", pigmentation: "B", under_eye: "C", ageing: "A", scars: "A" }, { age: 25 })!;
    expect(text(g, "Areas to Improve")).toContain("early pigmentation");
    expect(text(g, "Areas to Improve")).toContain("stable for now");
    expect(text(g, "What Looks Good")).not.toContain("light spots");
  });

  it("greets by name and shows Good to Know once", () => {
    const g = gradeGlance({ acne: "C" }, { name: "Asha Rao", age: 24 })!;
    expect(g.intro).toMatch(/^Hi Asha, this is a first look/);
    expect(glanceLines(g.lines).filter((l) => l.label === "Good to Know")).toHaveLength(1);
    expect(gradeGlance({}, {})).toBeNull();
  });
});
