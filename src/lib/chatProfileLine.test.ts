import { describe, expect, it } from "vitest";
import { chatProfileLine } from "@/src/lib/chatProfileLine";

describe("what the chat already knows", () => {
  it("states the age and concern so they are not asked again", () => {
    const line = chatProfileLine({ age: 26, gender: "female", primaryConcern: "Acne" });
    expect(line).toContain("age 26");
    expect(line).toContain("main concern: Acne");
    expect(line).toContain("never ask");
  });
  it("says nothing when the form is empty", () => {
    expect(chatProfileLine({ age: null, gender: " " })).toBe("");
    expect(chatProfileLine(null)).toBe("");
  });
});
