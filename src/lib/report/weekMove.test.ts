import { describe, expect, it } from "vitest";
import { weekMove } from "@/src/lib/report/weekMove";
import { buildGlance } from "@/src/lib/report/reportGlance";

const now = [{ key: "active_acne", score100: 72 }, { key: "acne_scars", score100: 60 }, { key: "wrinkles", score100: 50 }];
const before = [{ key: "active_acne", score100: 75 }, { key: "acne_scars", score100: 60 }, { key: "wrinkles", score100: 50 }];

describe("what moved this week", () => {
  it("says score, shows both numbers, and is red for a drop", () => {
    const m = weekMove({ current: now, previous: before, comparable: true })!;
    expect(m.text).toBe("Your breakout score dipped this week, from 75 to 72.");
    expect(m.tone).toBe("down");
    expect(m.note).toBe("It is still a good score.");
  });
  it("is green for a rise and has no calming note", () => {
    const m = weekMove({ current: before, previous: now, comparable: true })!;
    expect(m.text).toBe("Your breakout score went up this week, from 72 to 75.");
    expect(m.tone).toBe("up");
    expect(m.note).toBeUndefined();
  });
  it("says steady when nothing moved by 3 or more, and nothing when the photos cannot be compared", () => {
    expect(weekMove({ current: before, previous: [{ key: "active_acne", score100: 74 }, ...before.slice(1)], comparable: true })?.tone).toBe("steady");
    expect(weekMove({ current: now, previous: before, comparable: false })).toBeNull();
  });
  it("picks the biggest move and never raises fine lines for a patient under 35", () => {
    const prev = [...before.slice(0, 2), { key: "wrinkles", score100: 70 }];
    expect(weekMove({ current: now, previous: prev, comparable: true })!.text).toContain("fine lines score dipped");
    expect(weekMove({ current: now, previous: prev, comparable: true, skip: ["wrinkles"] })!.text).toContain("breakout score");
  });
  it("opens the glance with the greeting, then the coloured move", () => {
    const move = weekMove({ current: now, previous: before, comparable: true });
    const g = buildGlance({ llm: { summary: "Hi Keshav. Your breakouts dipped this week, from 75 to 72, so a few more pimples are showing." }, scores: {}, move, firstName: "Keshav" })!;
    expect(g.intro).toBe("Hi Keshav.");
    expect(g.move?.tone).toBe("down");
    // Without a worked-out move the AI's own opening is kept.
    expect(buildGlance({ llm: { summary: "Hi Asha. Good start." }, scores: {} })!.intro).toBe("Hi Asha. Good start.");
  });
});
