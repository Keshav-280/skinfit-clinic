import { describe, expect, it } from "vitest";
import { cleanEdits } from "@/src/lib/medixora/edits";
import { machineGlance, sixFromMachine } from "@/src/lib/medixora/glance";

const row = (name: string, front: number) => ({ name, front, left: null, right: null });
const scores = [row("Acne", 42), row("Superficial pigment", 50), row("Deep Pigment", 50), row("Wrinkle", 20), row("Collagen", 70), row("Pores", 93)];

describe("machine scores for the six areas", () => {
  it("averages the pigment measures and invents nothing for scars or under-eye", () => {
    expect(sixFromMachine(scores)).toEqual({ active_acne: 42, pigmentation: 50, wrinkles: 20, sagging_volume: 70 });
  });
  it("writes page one without raising wrinkles under 35", () => {
    const lines = machineGlance(scores, { age: 26, concern: "Pigmentation" });
    const text = (label: string) => lines.find((l) => l.label === label)?.text ?? "";
    expect(text("Your Priorities")).toBe("1. Dark spots  \u00B7  2. Breakouts  \u00B7  3. Firmness and collagen");
    expect(text("What Looks Good")).toContain("Firmness and collagen");
    expect(text("Needs Care")).toContain("starting stage");
    expect(text("Weekly Skin Goals").split("\n")).toHaveLength(4);
    expect(text("Skin Care Cautions")).toContain("sunscreen");
  });
});

describe("doctor's edits", () => {
  it("keeps the words, limits scores and drops what the PDF cannot print", () => {
    const e = cleanEdits({ skinTypeCode: "orpt", overallScore: 140, observations: [{ title: "Medixora says \u2019ok\u2019 \u{1F600}", score: -3 }], glance: [{ label: "Needs Care", text: "a\nb" }, { label: "", text: "x" }] });
    expect(e?.skinTypeCode).toBe("ORPT");
    expect(e?.overallScore).toBe(100);
    expect(e?.observations[0]).toEqual({ title: "Skin analysis says 'ok'", commentary: "", score: 0 });
    expect(e?.glance).toEqual([{ label: "Needs Care", text: "a\nb" }]);
    expect(cleanEdits("no")).toBeNull();
  });
});
