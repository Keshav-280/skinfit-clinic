import { describe, expect, it } from "vitest";
import { majorConcern, SKIN_CAUTIONS } from "@/src/lib/report/skinCautions";
import { cautionFor } from "@/src/lib/report/adviceLibrary";
import { buildGlance } from "@/src/lib/report/reportGlance";

describe("skin care cautions", () => {
  it("follows the patient's lowest area", () => {
    expect(majorConcern({ active_acne: 40, pigmentation: 70 })).toBe("active_acne");
    expect(SKIN_CAUTIONS[majorConcern({ active_acne: 80, pigmentation: 45 })!]).toMatch(/sunscreen/);
    expect(SKIN_CAUTIONS.active_acne).toMatch(/cleanser/);
    expect(majorConcern({ wrinkles: 10, pigmentation: 60 }, ["wrinkles"])).toBe("pigmentation");
    expect(majorConcern({})).toBeNull();
  });
  it("uses the staff scores on a reviewed report, and the written line otherwise", () => {
    const llm = { summary: "Hi. Good start.", glance: { doing_well: "a.", needs_attention: "b.", avoid: "Try not to pick." } };
    const caution = (scores: unknown) => buildGlance({ llm, scores })?.lines.find((l) => l.label === "Skin Care Cautions")?.text;
    expect(caution({ staffReview: { scores: { pigmentation: 30, active_acne: 70 } } })).toBe(cautionFor("pigmentation", 30));
    expect(caution({})).toBe("Try not to pick.");
  });
});
