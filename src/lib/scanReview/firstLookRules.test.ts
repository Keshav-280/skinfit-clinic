import { describe, expect, it } from "vitest";
import {
  checkFirstLook,
  firstLookGlance,
  FIRST_LOOK_LOCKED_LINE,
  FIRST_LOOK_LOCKED_SECTIONS,
  standingsFromValues,
  isUnderWrinkleAge,
  hasEarlyPigmentation,
  withFixedWording,
  routineFallbackGlance,
  hasYoungUnderEyeConcern,
  UNDER_EYE_LINE,
  EARLY_PIGMENTATION_LINE,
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
  doing_well: "Firmness is an area of strength in your skin, and fine lines concerns are minimal.",
  needs_attention: "Breakouts and acne marks are the key area to focus on right now.",
  goal: [
    "Cleanse gently every morning and night, as this may help keep pores clear.",
    "Wear sunscreen before leaving home, because sun may make marks last longer.",
    "Change your pillowcase weekly, which may help reduce new pimples on the cheeks.",
  ].join("\n"),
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
    const bad = { ...good, doing_well: "Your breakouts and firmness look good." };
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
    expect(checkFirstLook({ ...good, goal: "" }, standings).join(" ")).toMatch(/3 to 4 separate lines/);
  });
});

describe("firstLookGlance", () => {
  it("builds the labelled lines without a Focus Areas line", () => {
    const g = firstLookGlance(good);
    expect(g?.lines.map((l) => l.label)).toEqual([
      "What Looks Good",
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

describe("under 35, wrinkles are never a problem", () => {
  const young = standingsFromValues(
    { active_acne: 40, acne_scar: 55, pigmentation: 62, under_eye: 70, wrinkles: 20, sagging_volume: 85 },
    { underWrinkleAge: true }
  );
  it("ranks wrinkles as a strength even when the model read them as the weakest", () => {
    expect(young.find((s) => s.key === "wrinkles")?.standing).toBe("strongest");
  });
  it("rejects a mention of lines anywhere but the strengths", () => {
    for (const key of ["intro", "needs_attention", "goal", "avoid"] as const) {
      const bad = { ...good, [key]: "Take gentle care of your fine lines this week please." };
      expect(checkFirstLook(bad, young, { underWrinkleAge: true }).join(" ")).toMatch(`${key} must not mention wrinkles`);
    }
    expect(checkFirstLook(good, young, { underWrinkleAge: true })).toEqual([]);
  });
  it("applies only below 35 and only when the age is known", () => {
    expect([34, 35, 50, null, 0].map(isUnderWrinkleAge)).toEqual([true, false, false, false, false]);
  });
});

describe("early pigmentation under 30", () => {
  it("applies only to a known age under 30 with a mild reading", () => {
    expect(hasEarlyPigmentation(24, 65)).toBe(true);
    expect([hasEarlyPigmentation(30, 65), hasEarlyPigmentation(24, 85), hasEarlyPigmentation(24, 40), hasEarlyPigmentation(null, 65)]).toEqual([false, false, false, false]);
  });
  it("leaves pigmentation to the fixed wording and keeps the AI off it", () => {
    const s = standingsFromValues(
      { active_acne: 40, acne_scar: 55, pigmentation: 62, under_eye: 70, wrinkles: 80, sagging_volume: 85 },
      { earlyPigmentation: true }
    );
    expect(s.some((a) => a.key === "pigmentation")).toBe(false);
    const bad = { ...good, avoid: "Do not skip sunscreen, or your dark spots may linger." };
    expect(checkFirstLook(bad, s, { earlyPigmentation: true }).join(" ")).toMatch(/must not mention dark spots/);
    expect(withFixedWording(good, { earlyPigmentation: true }).needs_attention).toBe(`${good.needs_attention} ${EARLY_PIGMENTATION_LINE}`);
  });
});

describe("plain words and young under-eye", () => {
  it("rejects strong and weak, which readers take the wrong way", () => {
    const bad = { ...good, doing_well: "Fine lines are your strongest area right now." };
    expect(checkFirstLook(bad, standings).join(" ")).toMatch(/strong/);
  });
  it("uses the fixed under-eye wording only under 30 with a poor reading", () => {
    expect(hasYoungUnderEyeConcern(24, 35)).toBe(true);
    expect([hasYoungUnderEyeConcern(24, 60), hasYoungUnderEyeConcern(31, 35), hasYoungUnderEyeConcern(null, 35)]).toEqual([false, false, false]);
    expect(withFixedWording(good, { youngUnderEye: true }).needs_attention).toContain(UNDER_EYE_LINE);
    const bad = { ...good, avoid: "Do not sleep late, or dark circles may show more." };
    expect(checkFirstLook(bad, standings, { youngUnderEye: true }).join(" ")).toMatch(/under-eye area or dark circles/);
  });
});

describe("founder's wording and weekly goals", () => {
  it("needs the clear phrases and three or four goal lines", () => {
    const vague = { ...good, doing_well: "Firmness looks good right now today.", needs_attention: "Breakouts need care at the moment here." };
    const out = checkFirstLook(vague, standings).join(" ");
    expect(out).toMatch(/area of strength/);
    expect(out).toMatch(/biggest opportunity/);
    expect(checkFirstLook({ ...good, goal: good.goal.split("\n")[0]! }, standings).join(" ")).toMatch(/3 to 4 separate lines/);
  });
  it("has a basic routine with a reason for each step when nothing personal was written", () => {
    const text = routineFallbackGlance().lines[0]!.text;
    for (const step of ["Cleanser", "Toner", "Moisturiser", "Sunscreen"]) expect(text).toContain(step);
    expect(text.split("\n")).toHaveLength(4);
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
