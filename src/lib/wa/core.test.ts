import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnquiry } from "@/src/lib/wa/enquiry";
import { botMayReply, insideReplyWindow, normalizeBotAnswer, parseWebhook, webhookAllowed } from "@/src/lib/wa/core";

const hook = (value: unknown) => ({ entry: [{ changes: [{ value }] }] });

describe("incoming WhatsApp messages", () => {
  it("reads a text, a name, a status and a reply typed on the phone", () => {
    const r = parseWebhook(hook({
      contacts: [{ wa_id: "919800000001", profile: { name: "Test Person" } }],
      messages: [{ id: "a", from: "919800000001", timestamp: "1797590000", type: "text", text: { body: "Hi" } }, { id: "b", from: "919800000001", type: "image", image: {} }],
      message_echoes: [{ id: "c", from: "918000000000", to: "919800000001", type: "text", text: { body: "Hello from the desk" } }],
      statuses: [{ id: "z", status: "read" }],
    }));
    expect(r.messages.map((m) => [m.dir, m.text, m.phone])).toEqual([["in", "Hi", "919800000001"], ["in", "[image]", "919800000001"], ["out", "Hello from the desk", "919800000001"]]);
    expect(r.messages[0].name).toBe("Test Person");
    expect(r.statuses).toEqual([{ waId: "z", status: "read" }]);
  });
  it("ignores rubbish", () => {
    expect(parseWebhook(null).messages).toEqual([]);
    expect(parseWebhook(hook({ messages: [{ from: "1" }] })).messages).toEqual([]);
  });
});

describe("who may call the webhook", () => {
  const raw = '{"a":1}', secret = "app-secret", token = "a-long-random-token-123";
  const signature = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
  it("accepts Meta's signature or the secret key", () => {
    expect(webhookAllowed({ raw, signature, key: null, appSecret: secret })).toBe(true);
    expect(webhookAllowed({ raw, signature: null, key: token, verifyToken: token })).toBe(true);
  });
  it("accepts the secret key when another app signed the message", () => {
    expect(webhookAllowed({ raw, signature: "sha256=other", key: token, appSecret: secret, verifyToken: token })).toBe(true);
    expect(webhookAllowed({ raw, signature: "sha256=other", key: "wrong", appSecret: secret, verifyToken: token })).toBe(false);
  });
  it("refuses everything else, and everything when nothing is set up", () => {
    expect(webhookAllowed({ raw: raw + " ", signature, key: null, appSecret: secret })).toBe(false);
    expect(webhookAllowed({ raw, signature: null, key: "wrong", verifyToken: token })).toBe(false);
    expect(webhookAllowed({ raw, signature: null, key: "" })).toBe(false);
    expect(webhookAllowed({ raw, signature: null, key: "short", verifyToken: "short" })).toBe(false);
  });
});

describe("when the bot speaks", () => {
  const base = { botOnEverywhere: true, botOnChat: true, lastHumanAt: null, botRepliesLastHour: 0, now: new Date("2026-12-18T10:00:00Z") };
  it("stays quiet when off, after a staff reply, or in a loop", () => {
    expect(botMayReply(base)).toBe(true);
    expect(botMayReply({ ...base, botOnEverywhere: false })).toBe(false);
    expect(botMayReply({ ...base, botOnChat: false })).toBe(false);
    expect(botMayReply({ ...base, lastHumanAt: "2026-12-18T01:00:00Z" })).toBe(false);
    expect(botMayReply({ ...base, lastHumanAt: "2026-12-16T01:00:00Z" })).toBe(true);
    expect(botMayReply({ ...base, botRepliesLastHour: 30 })).toBe(false);
  });
  it("keeps the 24 hour rule and refuses an empty answer", () => {
    expect(insideReplyWindow("2026-12-18T09:00:00Z", base.now)).toBe(true);
    expect(insideReplyWindow("2026-12-16T09:00:00Z", base.now)).toBe(false);
    expect(insideReplyWindow(null, base.now)).toBe(false);
    expect(normalizeBotAnswer({ reply: " " })).toBeNull();
    expect(normalizeBotAnswer({ reply: "Sure", handoff: "yes", name: "null" })).toMatchObject({ reply: "Sure", handoff: false, name: "" });
  });
});

type P = { name: string; phone: string; interest: string; notes: string; createdAt: string };
const LEADS = new Function(readFileSync(join(process.cwd(), "crm/lab/leadreader.js"), "utf8") + "\nreturn LEADS;")() as {
  read: (t: string, now?: Date) => { people: P[]; skipped: number };
  fresh: (p: P[], known: Set<string>) => { add: P[]; already: number };
};
const now = new Date("2026-12-18T10:00:00Z");

describe("reading the lead sheet (made-up rows)", () => {
  it("reads a tab without a header row", () => {
    const r = LEADS.read('01/10/2026 12:10:24 am,pimples / acne scars,"yes, at another clinic",koramangala 3rd block,Test One,p:+919800000001\n', now);
    expect(r.people).toEqual([{ name: "Test One", phone: "9800000001", interest: "pimples / acne scars", notes: "Clinic: koramangala 3rd block. Past treatment: yes, at another clinic", createdAt: "2026-10-01T06:30:00.000Z" }]);
  });
  it("reads a tab with a header row, keeping follow-up notes", () => {
    const r = LEADS.read(" ,TIME & DATE,CONCERN,NAME,PH NUMBER,Remarks - Current status,Booked Appointment\nx,21/10/2026 1:00 pm,laser hair reduction (lhr),Test Two,9800000002,Will call back,Yes\n,,,,,,\n", now);
    expect(r.people[0]).toMatchObject({ name: "Test Two", interest: "laser hair reduction (lhr)", createdAt: "2026-10-21T06:30:00.000Z" });
    expect(r.people[0].notes).toBe("Status: Will call back. Marked booked in sheet: yes");
  });
  it("skips known numbers and merges repeats", () => {
    const p = (phone: string, notes: string): P => ({ name: "", phone, interest: "", notes, createdAt: "" });
    const r = LEADS.fresh([p("9800000001", "a"), p("9800000001", "b"), p("9800000002", "")], new Set(["9800000002"]));
    expect(r.already).toBe(1);
    expect(r.add).toEqual([{ name: "", phone: "9800000001", interest: "", notes: "a | b", createdAt: "" }]);
  });
});

describe("website enquiry form", () => {
  const good = { name: "Test Person", phone: "+91 98000 00001", concern: "Acne or acne scars", clinic: "Richmond Road (CBD)", whatsappOk: true };
  it("cleans the number and accepts a full form", () => {
    expect(parseEnquiry(good)).toMatchObject({ ok: true, value: { phone: "9800000001", whatsappOk: true } });
  });
  it("refuses bad input and never assumes consent", () => {
    for (const bad of [{ phone: "12345" }, { name: "<b>" }, { concern: "x" }, { clinic: "" }]) expect(parseEnquiry({ ...good, ...bad }).ok).toBe(false);
    expect(parseEnquiry({ ...good, whatsappOk: "true" })).toMatchObject({ value: { whatsappOk: false } });
  });
});
