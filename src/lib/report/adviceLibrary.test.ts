import { describe, expect, it } from "vitest";
import {
  ADVICE,
  SEVERITY_BANDS,
  bandOf,
  buildAdvice,
  GOOD_HEADLINE,
  cautionFor,
  findingsFor,
  headlineFor,
  pickGoals,
  type Band,
} from "@/src/lib/report/adviceLibrary";
import { CAUTION_AREAS, type CautionArea } from "@/src/lib/report/skinCautions";
import {
  CARE_PHRASES,
  GOOD_PHRASES,
  UNCLEAR_WORDS,
  WRINKLE_WORDS,
  checkFirstLook,
  type FirstLookText,
} from "@/src/lib/scanReview/firstLookRules";

const BANDS: Band[] = [1, 2, 3, 4, 5];
const words = (s: string) => s.trim().split(/\s+/).length;
const BANNED = /\b(declin\w*|trending|baseline|parameters?|diagnos\w*|scores?|points?|grade|percent\w*|out of)\b/i;
// Medicines, ingredients, procedures and conditions never appear in advice the AI did not check.
const MEDICAL = /\b(retinol|retinoid|acid|niacinamide|vitamin|peel|laser|microneedl\w*|botox|filler|steroid|antibiotic|isotretinoin|melasma|rosacea|eczema|psoriasis|cancer|hydroquinone|serum)\b/i;

const everyLine = () =>
  CAUTION_AREAS.flatMap((area) =>
    BANDS.flatMap((band) => {
      const a = ADVICE[area][band];
      return [a.status, a.caution, ...a.goals.map((g) => g.text)].map((text) => ({ area, band, text }));
    })
  );

describe("advice table", () => {
  it("has five levels for each of the six areas, covering 1 to 100 once", () => {
    expect(CAUTION_AREAS).toHaveLength(6);
    for (const area of CAUTION_AREAS) expect(Object.keys(ADVICE[area]).sort()).toEqual(["1", "2", "3", "4", "5"]);
    expect(SEVERITY_BANDS.map((b) => [b.from, b.to])).toEqual([[1, 20], [21, 40], [41, 60], [61, 80], [81, 100]]);
    expect([0, 1, 20, 21, 40, 41, 60, 61, 80, 81, 100, 130].map(bandOf)).toEqual([1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5]);
  });

  it("uses plain words: no numbers, scores, medicines, procedures or unclear words", () => {
    for (const { area, band, text } of everyLine()) {
      const where = `${area} level ${band}: ${text}`;
      expect(text, where).not.toMatch(/\d/);
      expect(text, where).not.toMatch(BANNED);
      expect(text, where).not.toMatch(MEDICAL);
      expect(text.replace(/areas? of strength/gi, ""), where).not.toMatch(UNCLEAR_WORDS);
      expect(text, where).not.toMatch(/[!—–]/);
      expect(text, where).not.toMatch(/[\u{1F000}-\u{1FFFF}]/u);
      expect(text, where).toMatch(/[.]$/);
    }
  });

  it("keeps every line a readable length, with three to five distinct goals", () => {
    for (const area of CAUTION_AREAS) {
      for (const band of BANDS) {
        const a = ADVICE[area][band];
        expect(words(a.status), `${area} ${band} status`).toBeGreaterThanOrEqual(5);
        expect(words(a.status), `${area} ${band} status`).toBeLessThanOrEqual(30);
        expect(words(a.caution), `${area} ${band} caution`).toBeLessThanOrEqual(30);
        expect(a.goals.length, `${area} ${band} goals`).toBeGreaterThanOrEqual(3);
        expect(a.goals.length).toBeLessThanOrEqual(5);
        expect(new Set(a.goals.map((g) => g.habit)).size, `${area} ${band} habits`).toBe(a.goals.length);
        for (const g of a.goals) {
          expect(words(g.text), g.text).toBeGreaterThanOrEqual(8);
          expect(words(g.text), g.text).toBeLessThanOrEqual(30);
        }
      }
    }
  });

  it("says plainly whether a level is good or needs care", () => {
    for (const area of CAUTION_AREAS) {
      for (const band of BANDS) {
        const status = ADVICE[area][band].status;
        expect(band >= 4 ? GOOD_PHRASES.test(status) : CARE_PHRASES.test(status), `${area} ${band}: ${status}`).toBe(true);
        expect(band >= 4 ? CARE_PHRASES.test(status) : GOOD_PHRASES.test(status)).toBe(false);
      }
    }
  });

  it("does not repeat the same ending in every sentence", () => {
    const statuses = CAUTION_AREAS.flatMap((area) => BANDS.map((band) => ADVICE[area][band].status));
    expect(statuses.filter((t) => /\bshowing\b/i.test(t))).toEqual([]);
    expect(new Set(statuses).size).toBe(statuses.length);
    // No one word (other than the required phrases) carries more than a third of the sentences.
    const count = (w: RegExp) => statuses.filter((t) => w.test(t)).length;
    expect(count(/\bpresent\b/i)).toBeLessThanOrEqual(10);
    expect(count(/\bvisible\b/i)).toBeLessThanOrEqual(10);
  });

  it("gives worse levels advice to see the dermatologist, and better levels none", () => {
    for (const area of CAUTION_AREAS) {
      expect(ADVICE[area][1].goals.some((g) => g.habit === "visit")).toBe(true);
      expect(ADVICE[area][5].goals.some((g) => g.habit === "visit")).toBe(false);
    }
  });
});

describe("choosing advice from results", () => {
  const sample = { active_acne: 30, acne_scar: 70, pigmentation: 55, under_eye: 62, wrinkles: 80, sagging_volume: 75 };

  it("gives the same advice for the same results, whoever the patient is", () => {
    const a = buildAdvice({ values: sample, concern: "acne", age: 28 });
    const b = buildAdvice({ values: { ...sample }, concern: "Acne / pimples", age: 41 });
    expect(a?.goals).toBe(b?.goals);
    expect(a?.caution).toBe(b?.caution);
    expect(a?.needsAttention).toBe(b?.needsAttention);
    expect(a?.priorities).toEqual(["active_acne", "pigmentation", "under_eye"]);
  });

  it("picks four goals, one habit each, led by the first priority", () => {
    const goals = buildAdvice({ values: sample, concern: null, age: 28 })!.goals.split("\n");
    expect(goals).toHaveLength(4);
    expect(goals[0]).toBe(ADVICE.active_acne[2].goals[0]!.text);
    expect(goals[1]).toBe(ADVICE.active_acne[2].goals[1]!.text);
    expect(new Set(goals).size).toBe(4);
    for (const area of CAUTION_AREAS) for (const band of BANDS) {
      const picked = pickGoals([{ area, score: SEVERITY_BANDS[band - 1]!.to }, { area: "pigmentation", score: 50 }, { area: "under_eye", score: 50 }]);
      expect(picked.length).toBe(4);
      expect(new Set(picked).size).toBe(4);
    }
  });

  it("names strengths and care areas by level, and the caution follows the first priority", () => {
    const a = buildAdvice({ values: sample, concern: null, age: 28 })!;
    // One short sentence each, naming the two areas together.
    expect(a.needsAttention).toBe("Breakouts and dark spots are your biggest opportunities right now.");
    expect(a.doingWell).toBe("Good news: fine lines and firmness look good, and concerns are minimal in your current scan.");
    expect(a.caution).toBe(cautionFor("active_acne", 30));
  });

  it("changes the advice as the level changes", () => {
    const at = (score: number) => buildAdvice({ values: { ...sample, active_acne: score }, concern: null, age: 28 })!;
    const cautions = [10, 30, 50].map((s) => at(s).caution);
    expect(new Set(cautions).size).toBe(3);
  });

  it("says nothing needs urgent care when every area is good", () => {
    const a = buildAdvice({ values: { active_acne: 85, acne_scar: 90, pigmentation: 70, under_eye: 75, wrinkles: 88, sagging_volume: 82 }, concern: null, age: 28 })!;
    expect(a.needsAttention).toMatch(/^No area needs urgent care/);
    expect(a.doingWell).toBe("Good news: fine lines and acne marks are areas of strength in your skin.");
  });

  it("says it in one sentence, with singular and plural wording right", () => {
    const one = buildAdvice({ values: { active_acne: 80, acne_scar: 90, pigmentation: 85, under_eye: 90, wrinkles: 95, sagging_volume: 25 }, concern: null, age: 40 })!;
    expect(one.needsAttention).toBe("Firmness is your biggest opportunity right now.");
    expect(one.doingWell).toBe("Good news: fine lines and acne marks are areas of strength in your skin.");
    const mid = buildAdvice({ values: { active_acne: 50, acne_scar: 90, pigmentation: 85, under_eye: 90, wrinkles: 95, sagging_volume: 70 }, concern: null, age: 40 })!;
    expect(mid.needsAttention).toBe("Breakouts are the key area to focus on right now.");
    for (const text of [one.needsAttention, one.doingWell, mid.needsAttention]) expect(text.split(/[.!?]\s/).length).toBe(1);
  });

  it("never puts fine lines to a patient under 35 as a problem", () => {
    const low = { ...sample, wrinkles: 5 };
    const a = buildAdvice({ values: low, concern: "wrinkles", age: 29 })!;
    expect(a.priorities).not.toContain("wrinkles");
    for (const field of [a.needsAttention, a.goals, a.caution]) expect(field).not.toMatch(WRINKLE_WORDS);
    // At 35 and over the same results do put them forward.
    expect(buildAdvice({ values: low, concern: null, age: 35 })!.priorities[0]).toBe("wrinkles");
  });

  it("leaves out sentences for areas whose wording is written separately", () => {
    const a = buildAdvice({ values: { ...sample, pigmentation: 20 }, concern: null, age: 25, fixedAreas: ["pigmentation"] })!;
    expect(a.needsAttention).not.toMatch(/Dark spots/);
    expect(a.goals).toMatch(/sunscreen/i);
    const only = buildAdvice({ values: { active_acne: 80, acne_scar: 80, pigmentation: 55, under_eye: 80, wrinkles: 80, sagging_volume: 80 }, concern: null, age: 25, fixedAreas: ["pigmentation"] })!;
    expect(only.needsAttention).toBe("");
  });

  it("returns nothing without results", () => {
    expect(buildAdvice({ values: {}, concern: null, age: 30 })).toBeNull();
    expect(buildAdvice({ values: null, concern: null, age: 30 })).toBeNull();
  });

  it("passes the first look's own wording checks for every area at every level", () => {
    for (const age of [24, 40]) {
      for (const area of CAUTION_AREAS) {
        for (const band of BANDS) {
          const values = Object.fromEntries(CAUTION_AREAS.map((a) => [a, 70]));
          values[area] = SEVERITY_BANDS[band - 1]!.to;
          const a = buildAdvice({ values, concern: null, age })!;
          const text: FirstLookText = {
            intro: "Hi Asha, this is a first look from kAI. The clinic's dermatologist will confirm it in a detailed review.",
            doing_well: a.doingWell,
            needs_attention: a.needsAttention || "No area needs urgent care right now, so keep up your routine to keep your skin this way.",
            goal: a.goals,
            avoid: a.caution,
          };
          const problems = checkFirstLook(text, [], { underWrinkleAge: age < 35 }).filter((p) => !/needs_attention must use/.test(p));
          expect(problems, `${area} level ${band} age ${age}`).toEqual([]);
        }
      }
    }
  });
});

describe("every area is covered", () => {
  it("has all six areas", () => {
    const areas: CautionArea[] = ["active_acne", "acne_scar", "pigmentation", "under_eye", "wrinkles", "sagging_volume"];
    expect([...CAUTION_AREAS]).toEqual(areas);
  });
});

describe("headline and the note under each score", () => {
  it("names the first priority, or says the skin looks good", () => {
    expect(headlineFor("sagging_volume", 46)).toBe("Firmness is the key area to focus on this week.");
    expect(headlineFor("active_acne", 30)).toBe("Breakouts are the key area to focus on this week.");
    expect(headlineFor("under_eye", 55)).toBe("The under-eye area is the key area to focus on this week.");
    expect(headlineFor("active_acne", 75)).toBe(GOOD_HEADLINE);
    const a = buildAdvice({ values: { active_acne: 72, acne_scar: 60, pigmentation: 68, under_eye: 70, wrinkles: 90, sagging_volume: 46 }, concern: "acne", age: 32 })!;
    // The patient's own concern (breakouts) does not lead when another area is clearly lower.
    expect(a.headline).toBe("Firmness is the key area to focus on this week.");
  });

  it("writes the same note under a score as the table says for that level", () => {
    const rows = [
      { key: "active_acne", score100: 72 },
      { key: "acne_scars", score100: 30 },
      { key: "skin_quality", score100: 60 },
    ];
    const f = findingsFor(rows, 32);
    expect(f.active_acne).toBe(ADVICE.active_acne[4].status);
    expect(f.acne_scars).toBe(ADVICE.acne_scar[2].status);
    expect(f.skin_quality).toBeUndefined();
    // Under 35, fine lines read as good whatever the reading.
    expect(findingsFor([{ key: "wrinkles", score100: 10 }], 29).wrinkles).toBe(ADVICE.wrinkles[5].status);
    expect(findingsFor([{ key: "wrinkles", score100: 10 }], 40).wrinkles).toBe(ADVICE.wrinkles[1].status);
  });
});
