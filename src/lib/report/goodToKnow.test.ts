import { describe, expect, it } from "vitest";
import { glanceLines, goodToKnow } from "./goodToKnow";

describe("good to know", () => {
  it("speaks about the area named first", () => {
    expect(goodToKnow("Firmness is the key area to focus on right now. Acne marks also need care.")).toMatch(/volume/);
    expect(goodToKnow("Acne marks and firmness are the key areas to focus on right now.")).toMatch(/fade/);
  });

  it("adds one line after Areas to Improve, and none when no area is named", () => {
    const with1 = glanceLines([{ label: "Areas to Improve", text: "Dark spots are the key area to focus on right now." }]);
    expect(with1.map((l) => l.label)).toEqual(["Areas to Improve", "Good to Know"]);
    expect(glanceLines([{ label: "Areas to Improve", text: "No area needs urgent care right now." }])).toHaveLength(1);
  });
});
