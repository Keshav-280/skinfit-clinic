import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

type Record_ = Record<string, { fails: number; alerted: boolean; text: string }>;
const { decide, hostProblems, smsVerdict } = createRequire(import.meta.url)("../../scripts/monitor-alert.cjs") as {
  smsVerdict: (status: number, body: unknown) => { checked: boolean; text?: string };
  decide: (
    previous: Record_,
    problems: Record<string, string>,
    unknown?: string[]
  ) => { state: Record_; broke: string[]; recovered: Array<{ key: string }> };
  hostProblems: (host: Record<string, unknown>) => Record<string, string>;
};

const healthy = {
  site: "200",
  services: "postgres redis web ml-worker ml-inference acne-detector spot-detector",
  disk: 76,
  backupAgeMin: 300,
};

describe("server alerts", () => {
  it("is quiet when everything is fine", () => {
    expect(hostProblems(healthy)).toEqual({});
  });

  it("names each thing that is wrong", () => {
    const p = hostProblems({ site: "000", services: "postgres redis web", disk: 95, backupAgeMin: -1 });
    expect(Object.keys(p).sort()).toEqual(["backup", "disk", "services", "site"]);
    expect(p.services).toContain("ml-worker");
  });

  it("waits for two failures, alerts once, then reports the recovery once", () => {
    const first = decide({}, { site: "down" });
    expect(first.broke).toEqual([]);
    const second = decide(first.state, { site: "down" });
    expect(second.broke).toEqual(["site"]);
    second.state.site!.alerted = true;
    expect(decide(second.state, { site: "down" }).broke).toEqual([]);
    expect(decide(second.state, {}).recovered.map((r) => r.key)).toEqual(["site"]);
  });

  it("warns before the phone sign-in SMS balance runs out", () => {
    expect(smsVerdict(200, { return: true, wallet: "5566.0100" })).toEqual({ checked: true });
    expect(smsVerdict(200, { return: true, wallet: "42.50" }).text).toContain("Rs 42");
    expect(smsVerdict(412, { return: false, status_code: 412 }).text).toContain("key");
    expect(smsVerdict(502, null)).toEqual({ checked: false });
  });

  it("does not call something recovered when it could not be checked", () => {
    const before = { openai: { fails: 2, alerted: true, text: "no credit" } };
    const out = decide(before, {}, ["openai"]);
    expect(out.recovered).toEqual([]);
    expect(out.state).toEqual(before);
  });
});
