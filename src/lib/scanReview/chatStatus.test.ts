import { describe, expect, it } from "vitest";
import { chatReviewStatusLine } from "@/src/lib/scanReview/chatStatus";

describe("chat review status", () => {
  it("says nothing when no scan is waiting", () => {
    expect(chatReviewStatusLine({ state: "none" })).toBe("");
  });

  it("tells the chat a scan is under review, with the 48 hour wait and no guessing", () => {
    const line = chatReviewStatusLine({ state: "pending" });
    expect(line).toContain("clinic team is reviewing it");
    expect(line).toContain("48 hours");
    expect(line).toContain("never guess");
    expect(line).toContain("Clinic Support");
  });

  it("passes on the retake reason on one line", () => {
    const line = chatReviewStatusLine({ state: "retake", reason: "Too dark.\nUse daylight." });
    expect(line).toContain('"Too dark. Use daylight."');
    expect(line).toContain("take the scan again");
  });
});
