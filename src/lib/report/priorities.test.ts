import { describe, expect, it } from "vitest";
import { concernArea, currentSkinType, pickPriorities, priorityLines, skinTypeCode } from "@/src/lib/report/priorities";

const scores = { active_acne: 40, acne_scar: 70, pigmentation: 45, under_eye: 80, wrinkles: 85, sagging_volume: 75 };

describe("priorities", () => {
  it("follows the scores when one area is clearly the worst", () => {
    expect(pickPriorities({ ...scores, active_acne: 20 }, "Pigmentation")).toEqual(["active_acne", "pigmentation", "acne_scar"]);
  });
  it("lets the patient's concern decide between close areas", () => {
    expect(pickPriorities(scores, "Pigmentation")[0]).toBe("pigmentation");
  });
  it("does not put a concern that is scoring well first", () => {
    expect(pickPriorities(scores, "Dark Circles")[0]).toBe("active_acne");
    expect(pickPriorities(scores, null)[0]).toBe("active_acne");
  });
  it("lists three, numbered, and can leave wrinkles out", () => {
    expect(priorityLines(pickPriorities(scores, null))).toBe("1. Breakouts\n2. Dark spots\n3. Acne marks");
    expect(pickPriorities({ wrinkles: 1, active_acne: 50 }, null, ["wrinkles"])).toEqual(["active_acne"]);
  });
  it("reads the questionnaire words", () => {
    expect([concernArea("Acne Scars"), concernArea("Acne"), concernArea("Melasma"), concernArea("Hair fall")]).toEqual(["acne_scar", "active_acne", "pigmentation", null]);
  });
});

describe("skin type code", () => {
  it("follows the clinic's four-letter rule", () => {
    expect(skinTypeCode(30, 24)?.code).toBe("OSTN");
    expect(skinTypeCode(70, 35)?.code).toBe("CSTW");
    expect(skinTypeCode(70, null)).toBeNull();
    expect(skinTypeCode(undefined, 24)).toBeNull();
  });
});

describe("currentSkinType", () => {
  it("renames a skin type saved under the earlier names", () => {
    expect(currentSkinType({ code: "MRPT", words: ["Moderate", "Resistant", "Pigmented", "Tight"] })).toEqual({
      code: "CSTN",
      words: ["Combinational", "Sensitive", "Tan", "Non-wrinkled"],
    });
  });
});
