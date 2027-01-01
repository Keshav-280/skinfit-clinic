import { describe, expect, it } from "vitest";
import { oneKeyArea } from "./oneKeyArea";

describe("oneKeyArea", () => {
  it("keeps the first key area and softens the next", () => {
    expect(
      oneKeyArea("Firmness is the key area to focus on right now, with some sagging showing. Acne marks are the key area to focus on right now, with a few marks.")
    ).toBe("Firmness is the key area to focus on right now, with some sagging showing. Acne marks also need care, with a few marks.");
  });

  it("leaves a single or joined sentence as it is", () => {
    const one = "Breakouts and dark spots are the key areas to focus on right now.";
    expect(oneKeyArea(one)).toBe(one);
  });
});
