import { describe, expect, it } from "vitest";
import { isCrmHost, isSameSite, newRecordProblem, normalizeCommand, parseOps, MAX_OPS_PER_REQUEST } from "@/src/lib/crm/rules";

const put = (c: string, id: string, data: Record<string, unknown>, baseVersion = 0) => ({ c, id, op: "put", data, baseVersion });

describe("crm parseOps", () => {
  it("accepts a normal save", () => {
    const r = parseOps({ ops: [put("clients", "c1", { id: "c1", firstName: "A", lastName: "B" }), { c: "leads", id: "l1", op: "del", baseVersion: 2 }] });
    expect(r.ok).toBe(true);
  });
  it("refuses an unknown collection, a bad id and a mismatching id", () => {
    expect(parseOps({ ops: [put("users", "x", { id: "x" })] }).ok).toBe(false);
    expect(parseOps({ ops: [put("clients", "a b", { id: "a b" })] }).ok).toBe(false);
    expect(parseOps({ ops: [put("clients", "c1", { id: "c2" })] }).ok).toBe(false);
  });
  it("refuses settings with any id other than main", () => {
    expect(parseOps({ ops: [put("settings", "other", { id: "other" })] }).ok).toBe(false);
    expect(parseOps({ ops: [put("settings", "main", { id: "main" })] }).ok).toBe(true);
  });
  it("refuses too many changes, giant records and bad versions", () => {
    const many = Array.from({ length: MAX_OPS_PER_REQUEST + 1 }, (_, i) => put("clients", "c" + i, { id: "c" + i }));
    expect(parseOps({ ops: many }).ok).toBe(false);
    expect(parseOps({ ops: [put("clients", "c1", { id: "c1", blob: "x".repeat(700_000) })] }).ok).toBe(false);
    expect(parseOps({ ops: [put("clients", "c1", { id: "c1" }, -1)] }).ok).toBe(false);
    expect(parseOps({ ops: "nope" }).ok).toBe(false);
  });
});

describe("crm new record rules", () => {
  it("a new client or lead needs a first name; a last name is optional", () => {
    expect(newRecordProblem("clients", { lastName: "Rao" })).toMatch(/first name/);
    expect(newRecordProblem("clients", { firstName: " " })).toMatch(/first name/);
    expect(newRecordProblem("clients", { firstName: "Asha" })).toBeNull();
    expect(newRecordProblem("leads", {})).toMatch(/first name/);
    expect(newRecordProblem("leads", { firstName: "Asha" })).toBeNull();
    expect(newRecordProblem("invoices", {})).toBeNull();
  });
});

describe("crm request checks", () => {
  it("only trusts posts from the same site", () => {
    expect(isSameSite("https://crm.skinfitwellness.in", "crm.skinfitwellness.in")).toBe(true);
    expect(isSameSite("https://evil.example", "crm.skinfitwellness.in")).toBe(false);
    expect(isSameSite(null, "crm.skinfitwellness.in")).toBe(true);
  });
  it("knows the CRM address", () => {
    expect(isCrmHost("crm.skinfitwellness.in")).toBe(true);
    expect(isCrmHost("CRM.skinfitwellness.in:443")).toBe(true);
    expect(isCrmHost("my.skinfitwellness.in")).toBe(false);
    expect(isCrmHost(null)).toBe(false);
  });
});

import { allowRequest, normalizeUnderstanding } from "@/src/lib/crm/rules";

describe("crm smart search: reading the model's answer", () => {
  it("keeps only known things", () => {
    const u = normalizeUnderstanding({ reply_lang: "hl", patient_name: "Priya Francis!!", refers_to_current: false, phone: "98 765-43210", facets: ["procedures", "paid", "delete_everything", 7], period: "month", list: true }, "q");
    expect(u).toMatchObject({ lang: "hl", facets: ["procedures", "paid"], period: "month", nameTokens: ["priya", "francis"], phone: "9876543210", list: true, pronoun: false });
  });
  it("falls back safely on nonsense", () => {
    expect(normalizeUnderstanding("x", "q")).toBeNull();
    expect(normalizeUnderstanding({ reply_lang: "fr", period: "someday", facets: "all" }, "q")).toMatchObject({ lang: "en", period: null, facets: [] });
    expect(normalizeUnderstanding({ phone: "12" }, "q")?.phone).toBe("");
  });
  it("limits how often one person can ask", () => {
    const log = new Map<string, number[]>();
    for (let i = 0; i < 3; i++) expect(allowRequest(log, "u", 1000 + i, 3)).toBe(true);
    expect(allowRequest(log, "u", 1010, 3)).toBe(false);
    expect(allowRequest(log, "u", 62_000, 3)).toBe(true);
  });
});

describe("crm normalizeCommand", () => {
  it("keeps good values and drops everything else", () => {
    const c = normalizeCommand({
      intent: "book", reply_lang: "hl", name: "Priya <b>Sharma</b> 123", phone: "+91 98765-43210", date: "2026-12-19", time: "16:00", doctor: "Ruby",
      items: [{ kind: "Procedure", name: "LHR", qty: 2, rate: "5000" }, { kind: "Weird", name: "", qty: 1 }], amount: "5k", method: "UPI", answer: "yes", status: "check-in",
      discount: { type: "percent", value: 10 },
    });
    expect(c).toMatchObject({ intent: "book", lang: "hl", name: "Priya b Sharma b", phone: "9876543210", date: "2026-12-19", time: "16:00", method: "UPI", answer: "yes", status: "check-in", discount: { type: "percent", value: 10 } });
    expect(c?.items).toEqual([{ kind: "Procedure", name: "LHR", qty: 2, rate: 5000 }]);
  });
  it("rejects bad dates, times, intents, methods and silly numbers", () => {
    const c = normalizeCommand({ intent: "delete_everything", date: "tomorrow", time: "25:00", method: "bitcoin", status: "gone", amount: -5, phone: "12", items: "x", discount: { type: "free", value: 5 } });
    expect(c).toMatchObject({ intent: "", date: "", time: "", method: "", status: "", amount: 0, phone: "", items: [], discount: null });
    expect(normalizeCommand("nope")).toBeNull();
    expect(normalizeCommand({ date: "2026-02-31" })?.date).toBe("");
  });
});
