import { describe, expect, it } from "vitest";
import { botSystemPrompt, dueFollowUp, normalizeBotAnswer } from "@/src/lib/wa/core";
import { grexaLead, grexaMessage } from "@/src/lib/wa/grexaImport";

describe("the bot's answers", () => {
  it("sends at most two short messages and keeps what it learned", () => {
    const a = normalizeBotAnswer({ replies: ["a", "b", "c"], intent: "callback", note: "wants a call", send_brochure: true });
    expect(a).toMatchObject({ replies: ["a", "b"], intent: "callback", note: "wants a call", sendBrochure: true });
    expect(normalizeBotAnswer({ reply: "hello" })?.replies).toEqual(["hello"]);
    expect(normalizeBotAnswer({ replies: [] })).toBeNull();
  });
  it("carries the rules, the prices and the staff's newer information", () => {
    const p = botSystemPrompt("Closed on 1 January", "today");
    expect(p).toContain("Rs 499");
    expect(p).toContain("Never diagnose");
    expect(p).toContain("Closed on 1 January");
  });
});

describe("follow-ups", () => {
  const now = new Date("2026-12-25T12:00:00Z");
  const chat = { sent: 0, lastSender: "bot", lastAt: "2026-12-25T11:00:00Z", lastInAt: "2026-12-25T11:00:00Z", needsStaff: false, botOnChat: true, lastHumanAt: null };
  it("nudges a quiet chat after half an hour, and only then", () => {
    expect(dueFollowUp(chat, now)).toBeTruthy();
    expect(dueFollowUp({ ...chat, lastInAt: "2026-12-25T11:50:00Z" }, now)).toBeNull();
  });
  it("stays quiet when staff are involved, the person spoke last, or 24 hours have passed", () => {
    expect(dueFollowUp({ ...chat, needsStaff: true }, now)).toBeNull();
    expect(dueFollowUp({ ...chat, lastSender: "customer" }, now)).toBeNull();
    expect(dueFollowUp({ ...chat, lastHumanAt: "2026-12-25T11:00:00Z" }, now)).toBeNull();
    expect(dueFollowUp({ ...chat, sent: 2 }, now)).toBeNull();
    expect(dueFollowUp({ ...chat, lastInAt: "2026-12-24T11:00:00Z" }, now)).toBeNull();
  });
});

describe("the Grexa history", () => {
  it("reads a lead and a message", () => {
    expect(grexaLead({ customer: { phone: "919800000001", name: "A", ld: { src: "meta_ads", n: "acne", at: "2026-12-01T00:00:00Z" } } }, "confirmed"))
      .toMatchObject({ phone: "9800000001", source: "Instagram ad", stage: "confirmed", aiNote: "acne" });
    expect(grexaMessage({ _id: "1", role: "admin", content: "Hi", sent_at: "2026-10-20T08:01:00+05:30" }, "919800000001", "A"))
      .toMatchObject({ dir: "out", sender: "staff", waId: "gx:1", at: "2026-10-20T02:31:00.000Z" });
    expect(grexaMessage({ _id: "2", role: "user", content: "", sent_at: "0001-01-01T00:00:00Z" }, "919800000001", "A")).toBeNull();
  });
});
