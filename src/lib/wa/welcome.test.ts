import { describe, expect, it } from "vitest";
import { optCommand, toWelcome, welcomeValues } from "@/src/lib/wa/core";

const now = new Date("2026-12-24T10:00:00Z");
const lead = (createdAt: string) => ({ createdAt });

describe("stop messages", () => {
  it("understands the button and plain words, only as the whole message", () => {
    expect(optCommand("Stop messages")).toBe("stop");
    expect(optCommand(" STOP. ")).toBe("stop");
    expect(optCommand("unsubscribe")).toBe("stop");
    expect(optCommand("START")).toBe("start");
    expect(optCommand("Can I stop the treatment?")).toBeNull();
    expect(optCommand("Book a consultation")).toBeNull();
  });
});

describe("who gets the welcome message", () => {
  it("never messages the old list on the first sync", () => {
    expect(toWelcome([lead("")], { firstSync: true, now })).toEqual([]);
  });
  it("messages only recent people, and nobody when a whole list is pasted in", () => {
    expect(toWelcome([lead("2026-12-24T06:30:00Z"), lead("2026-12-01T06:30:00Z"), lead("")], { firstSync: false, now })).toHaveLength(2);
    expect(toWelcome(Array.from({ length: 6 }, () => lead("")), { firstSync: false, now })).toEqual([]);
  });
  it("never fills the template with nothing", () => {
    expect(welcomeValues("Priya Sharma", "acne_and\nscars")).toEqual(["Priya", "acne and scars"]);
    expect(welcomeValues("", "")).toEqual(["there", "our services"]);
    expect(welcomeValues("Lead 4321", "Acne")).toEqual(["there", "Acne"]);
  });
});
