import { describe, expect, it } from "vitest";
import {
  checkFirstLook,
  firstLookGlance,
  FIRST_LOOK_LOCKED_LINE,
  FIRST_LOOK_LOCKED_SECTIONS,
  standingsFromValues,
  type FirstLookText,
} from "@/src/lib/scanReview/firstLookRules";

const standings = standingsFromValues({
  active_acne: 40,
  acne_scar: 55,
  pigmentation: 62,
  under_eye: 70,
  wrinkles: 80,
  sagging_volume: 85,
});

const good: FirstLookText = {
  intro: "This is a first look from kAI. The dermatologist at the clinic will confirm it in a detailed review.",
  doing_well: "Your fine lines and firmness are looking the strongest right now.",
  needs_attention: "Breakouts and acne marks need the most care at the moment.",
  goal: "Cleanse gently and wear sunscreen every morning this week.",
  avoid: "Go easy on picking at spots, as it can leave marks.",
};

describe("standingsFromValues", () => {
  it("puts the two lowest areas in need of care and the two highest as strongest, using only the order", () => {
    expect(standings.filter((s) => s.standing === "needs the most care").map((s) => s.key)).toEqual([
      "active_acne",
      "acne_scar",
    ]);
    expect(standings.filter((s) => s.standing === "strongest").map((s) => s.key)).toEqual([
      "wrinkles",
      "sagging_volume",
    ]);
    expect(JSON.stringify(standings)).not.toMatch(/\d/);
  });
  it("gives nothing when the model read too few areas", () => {
    expect(standingsFromValues({ active_acne: 40, wrinkles: 70 })).toEqual([]);
  });
});

describe("checkFirstLook", () => {
  it("accepts a clean first look", () => {
    expect(checkFirstLook(good, standings)).toEqual([]);
  });
  it("rejects any digit or score word", () => {
    expect(checkFirstLook({ ...good, goal: "Aim for a score of 80 this week." }, standings).length).toBeGreaterThan(0);
    expect(checkFirstLook({ ...good, goal: "Your score will rise this week." }, standings).length).toBeGreaterThan(0);
  });
  it("rejects praise for an area that needs the most care", () => {
    const bad = { ...good, doing_well: "Your breakouts and firmness look the strongest." };
    expect(checkFirstLook(bad, standings).join(" ")).toMatch(/doing_well must not praise/);
  });
  it("rejects criticism of an area that looks strongest, and a missing needs-care area", () => {
    const bad = { ...good, needs_attention: "Firmness needs the most care." };
    const out = checkFirstLook(bad, standings).join(" ");
    expect(out).toMatch(/needs_attention must name/);
    expect(out).toMatch(/must not criticise/);
  });
  it("rejects exclamation marks, emojis, unfinished sentences and missing fields", () => {
    expect(checkFirstLook({ ...good, avoid: "Go easy on picking at spots!" }, standings).length).toBeGreaterThan(0);
    expect(checkFirstLook({ ...good, avoid: "Go easy on picking at spots this week" }, standings).length).toBeGreaterThan(0);
    expect(checkFirstLook({ ...good, goal: "" }, standings).join(" ")).toMatch(/goal is missing/);
  });
});

describe("firstLookGlance", () => {
  it("builds the labelled lines without a Focus Areas line", () => {
    const g = firstLookGlance(good);
    expect(g?.lines.map((l) => l.label)).toEqual([
      "Skin Strengths",
      "Areas to Improve",
      "Weekly Skin Goals",
      "Skin Care Cautions",
    ]);
    expect(JSON.stringify(g)).not.toMatch(/\d/);
  });
  it("is empty when nothing has been written", () => {
    expect(firstLookGlance(null)).toBeNull();
  });
});

describe("locked sections", () => {
  it("every other section stays, with the one line", () => {
    expect(FIRST_LOOK_LOCKED_SECTIONS.length).toBeGreaterThanOrEqual(6);
    expect(FIRST_LOOK_LOCKED_LINE).toBe(
      "This section will be unlocked after a detailed review by the dermatologist at the clinic."
    );
  });
});
