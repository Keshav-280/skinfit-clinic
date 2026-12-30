import { describe, expect, it } from "vitest";
import { campaignTitle, cleanOld, grexaPicture } from "@/src/lib/wa/oldCampaigns";

describe("past campaigns", () => {
  it("are named by their first line", () => {
    expect(campaignTitle("\n*Fix it now* today\nmore")).toBe("Fix it now today");
  });
  it("fetch pictures only from Grexa", () => {
    expect(grexaPicture("https://user-service-cdn.grexa.ai/a/b c.png")).toBe("https://user-service-cdn.grexa.ai/a/b%20c.png");
    for (const bad of ["http://user-service-cdn.grexa.ai/a", "https://grexa.ai.evil.com/a", "https://localhost/a", "https://user-service-cdn.grexa.ai:8080/a", 4]) expect(grexaPicture(bad)).toBeNull();
  });
  it("show the name blank plainly", () => {
    expect(cleanOld({ oldId: "6b2b783332a64f529b9aea55", sentAt: "2026-12-22", text: "Hi {{customerFirstName}}, {{orgName}}" })?.body).toBe("Hi {name}, {orgName}");
  });
  it("keep numbers sane and skip what has no id or date", () => {
    expect(cleanOld({ oldId: "6b2b783332a64f529b9aea55", sentAt: "2026-12-23T13:20:06Z", text: "Hi", delivered: -3, read: "105" })).toMatchObject({ name: "Hi", delivered: 0, read: 105 });
    expect(cleanOld({ oldId: "x", sentAt: "2026-12-23" })).toBeNull();
    expect(cleanOld({ oldId: "6b2b783332a64f529b9aea55", sentAt: "soon" })).toBeNull();
  });
});
