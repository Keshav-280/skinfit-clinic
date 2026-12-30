import { describe, expect, it } from "vitest";
import { checkFill, filled, toNewTemplate, toOption } from "@/src/lib/crm/templateRules";
import { optCommand } from "@/src/lib/wa/core";
import { fileKind, headerMedia } from "@/src/lib/wa/fileRules";
import { pushAddress } from "@/src/lib/wa/pushRules";
import { welcomeFill, welcomeSettings } from "@/src/lib/wa/welcomeRules";

const meta = (body: string, samples: string[], extra: object[] = []) => ({ name: "t_1", language: "en", status: "APPROVED", category: "MARKETING", components: [...extra, { type: "BODY", text: body, example: { body_text: [samples] } }] });

describe("messages staff send by hand", () => {
  it("name the blanks and need every one filled, with a picture link when there is a picture", () => {
    const o = toOption(meta("Hi {{1}}, {{2}} off at {{3}}.", ["customerName", "discount", "orgName"], [{ type: "HEADER", format: "IMAGE" }]))!;
    expect(o.fields).toEqual(["name", "discount", "clinic"]);
    expect(o.media).toBe("image");
    expect(checkFill(o, ["Asha", "", "SkinFit"], "https://x/a.jpg")).toHaveProperty("error");
    expect(checkFill(o, ["Asha", "10%", "SkinFit"], "")).toHaveProperty("error");
    expect(checkFill(o, ["Asha", "10%", "SkinFit"], "https://x/a.jpg")).toMatchObject({ values: ["Asha", "10%", "SkinFit"] });
    expect(filled(o, ["Asha", "10%", "SkinFit"])).toBe("Hi Asha, 10% off at SkinFit.");
  });
  it("leave out what needs more than words and a picture", () => {
    expect(toOption(meta("Hi", [], [{ type: "HEADER", format: "DOCUMENT" }]))).toBeNull();
    expect(toOption(meta("Hi", [], [{ type: "HEADER", format: "VIDEO" }]))?.media).toBe("video");
    expect(toOption(meta("Hi", [], [{ type: "BUTTONS", buttons: [{ type: "URL", url: "https://x/{{1}}" }] }]))).toBeNull();
  });
});

describe("a new offer", () => {
  it("is marked as marketing, carries its picture and says how to stop", () => {
    const made = toNewTemplate("Hi {name}, a special price on facials this month.", 5, true, "4::abc") as unknown as { body: { category: string; components: Array<{ type: string; text?: string }> } };
    expect(made.body.category).toBe("MARKETING");
    expect(made.body.components.map((c) => c.type)).toEqual(["HEADER", "BODY", "FOOTER"]);
    const o = toOption({ ...made.body, status: "APPROVED" } as never)!;
    expect(o.media).toBe("image");
    expect(o.fields).toEqual(["name"]);
  });
  it("uses a stop word the system understands", () => {
    expect(optCommand("STOP")).toBe("stop");
  });
});

describe("files and alerts", () => {
  it("tells a picture from a video by its bytes, within WhatsApp's sizes", () => {
    const file = (head: number[], size = 100) => { const d = new Uint8Array(size); d.set(head); return d; };
    expect(headerMedia(file([0xff, 0xd8]))).toEqual({ type: "image/jpeg" });
    expect(headerMedia(file([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]))).toEqual({ type: "video/mp4" });
    expect(headerMedia(file([1, 2, 3]))).toHaveProperty("error");
    expect(headerMedia(file([0xff, 0xd8], 6_000_000))).toHaveProperty("error");
  });
  it("takes only what WhatsApp takes, within its sizes", () => {
    expect(fileKind("image/jpeg", 1000)).toEqual({ kind: "image" });
    expect(fileKind("application/pdf", 15_000_000)).toEqual({ kind: "document" });
    expect(fileKind("image/png", 6_000_000)).toHaveProperty("error");
    expect(fileKind("text/html", 10)).toHaveProperty("error");
  });
  it("sends alerts only to the browser makers' push services", () => {
    expect(pushAddress("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(pushAddress("https://web.push.apple.com/abc")).toBe(true);
    for (const bad of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://fcm.googleapis.com.evil.com/x", "https://169.254.169.254/x", 5]) expect(pushAddress(bad)).toBe(false);
  });
  it("keeps the welcome message off until a message is chosen and it is switched on", () => {
    expect(welcomeSettings({ on: true }).on).toBe(false);
    expect(welcomeSettings({ on: "yes", template: "a" }).on).toBe(false);
    expect(welcomeFill(["{name}", "about {concern}"], "Asha", "acne")).toEqual(["Asha", "about acne"]);
  });
});
