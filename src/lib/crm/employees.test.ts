import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Staff = { id: string; hours?: Record<number, { on: boolean; from: string; to: string }>; leaves?: Array<{ id: string; from: string; to: string; reason: string }> };
type Api = {
  dayHours: (s: Staff | undefined, key: string) => { set: boolean; off: boolean; from: number; to: number; why: string };
  slotOff: (s: Staff | undefined, key: string, min: number) => boolean;
  unavailableWhy: (id: string, start: string, end: string) => string;
};

// the page's own helpers that the employee code leans on (copied from crm/js/00-core.js)
const stubs = `
const IST = 330 * 60000;
const keyDow = (key) => new Date(key + "T00:00:00Z").getUTCDay();
function ist(iso) { const d = new Date(new Date(iso).getTime() + IST); return isNaN(d) ? null : { key: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; }
const staffById = new Map();
const ix = () => ({ staff: staffById });
`;
const code = readFileSync(join(process.cwd(), "crm/js/22-employees.js"), "utf8")
  .split("\n")
  // stop before the screens: only the availability helpers are needed here
  .slice(0, readFileSync(join(process.cwd(), "crm/js/22-employees.js"), "utf8").split("\n").findIndex((l) => l.startsWith("/* ---------- numbers for one person")))
  .join("\n");
const make = (staff: Staff[]) => {
  const api = new Function(`${stubs}\n${code}\nfor (const s of arguments[0]) staffById.set(s.id, s);\nreturn { dayHours, slotOff, unavailableWhy };`)(staff) as Api;
  return api;
};

const day = (from: string, to: string) => ({ on: true, from, to });
const off = { on: false, from: "10:00", to: "19:00" };
// 2026-12-21 is a Monday, 22 Tuesday, 24 Thursday
const ruby: Staff = { id: "r", hours: { 0: day("10:00", "19:00"), 1: day("12:00", "18:00"), 2: off, 3: day("10:00", "19:00"), 4: day("10:00", "19:00"), 5: day("10:00", "19:00"), 6: day("10:00", "19:00") }, leaves: [{ id: "l1", from: "2026-12-24", to: "2026-12-25", reason: "Family function" }] };

describe("employee working hours", () => {
  const { dayHours, slotOff, unavailableWhy } = make([ruby, { id: "new" }]);

  it("treats a person with no hours set as free all day", () => {
    expect(dayHours({ id: "x" }, "2026-12-22").off).toBe(false);
    expect(slotOff({ id: "x" }, "2026-12-22", 9 * 60)).toBe(false);
  });
  it("greys the weekly off day and a holiday, and says why", () => {
    expect(dayHours(ruby, "2026-12-22")).toMatchObject({ off: true, why: "Weekly off" });
    expect(dayHours(ruby, "2026-12-24")).toMatchObject({ off: true, why: "Holiday: Family function" });
    expect(dayHours(ruby, "2026-12-25").off).toBe(true); // last day of the holiday counts
    expect(dayHours(ruby, "2026-12-26").off).toBe(false);
  });
  it("a holiday applies even before hours are set", () => {
    expect(dayHours({ id: "y", leaves: [{ id: "l", from: "2026-12-22", to: "2026-12-22", reason: "" }] }, "2026-12-22")).toMatchObject({ off: true, why: "Holiday" });
  });
  it("greys half hours outside the working time of that weekday", () => {
    // Monday 12:00 to 18:00
    expect(slotOff(ruby, "2026-12-21", 11 * 60 + 30)).toBe(true);
    expect(slotOff(ruby, "2026-12-21", 12 * 60)).toBe(false);
    expect(slotOff(ruby, "2026-12-21", 17 * 60 + 30)).toBe(false);
    expect(slotOff(ruby, "2026-12-21", 18 * 60)).toBe(true);
  });
  it("warns when a booking does not fit", () => {
    const at = (d: string, from: string, to: string) => [new Date(`${d}T${from}:00+05:30`).toISOString(), new Date(`${d}T${to}:00+05:30`).toISOString()] as const;
    expect(unavailableWhy("r", ...at("2026-12-22", "11:00", "11:30"))).toBe("weekly off");
    expect(unavailableWhy("r", ...at("2026-12-21", "10:00", "10:30"))).toContain("12:00 PM to 6:00 PM");
    expect(unavailableWhy("r", ...at("2026-12-21", "13:00", "13:30"))).toBe("");
    expect(unavailableWhy("new", ...at("2026-12-22", "03:00", "03:30"))).toBe("");
  });
});

describe("order people are shown in", () => {
  it("is Dr Ruby, Dr Mili, Chandan, Rajia, Kokila, then anyone else A to Z", () => {
    const names = ["Kokila M", "Rajia", "Zed", "Chandan", "Dr Ruby Sachdev", "Amit", "Dr Mili Kaur"];
    const src = readFileSync(join(process.cwd(), "crm/js/22-employees.js"), "utf8");
    const list = new Function("DB", src.slice(0, src.indexOf("const teamNames")) + "\nreturn staffList();")({ staff: names.map((name) => ({ name })) }) as Array<{ name: string }>;
    expect(list.map((s) => s.name)).toEqual(["Dr Ruby Sachdev", "Dr Mili Kaur", "Chandan", "Rajia", "Kokila M", "Amit", "Zed"]);
  });
});
