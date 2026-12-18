import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Item = { name: string; qty: number; kind: string };
type Fields = {
  intent: string; name: string; phone: string; date: string; time: string; appt_for: string; appt_type: string; doctor_id: string;
  amount: number; full: boolean; method: string; status: string; answer: string; abort: boolean; items: Item[]; discount: { type: string; value: number } | null;
};
type Cmd = { fields: (t: string, c: unknown) => Fields; yesNo: (t: string) => string; intentOf: (t: string) => string; parseDate: (t: string, today: string) => string; parseTime: (t: string, bare?: boolean) => string };
// the reader is plain browser script; it needs the word reader (06) first
const CMD = new Function(readFileSync(join(process.cwd(), "crm/js/06-nlu.js"), "utf8") + "\n" + readFileSync(join(process.cwd(), "crm/js/07-cmd.js"), "utf8") + "\nreturn CMD;")() as Cmd;

const ctx = {
  today: "2026-12-18", // a Friday
  staff: [{ id: "s1", name: "Dr Ruby Sachdev" }, { id: "s2", name: "Anita Rao" }],
  catalog: [
    { kind: "Procedure", name: "LHR Full Body", rate: 20000, tax: 5 },
    { kind: "Procedure", name: "Hairboost", rate: 3000, tax: 5 },
    { kind: "Procedure", name: "Dr.Ruby Consultation", rate: 1000, tax: 0 },
    { kind: "Product", name: "Vitamin C Serum", rate: 1500, tax: 18 },
  ],
};
const f = (t: string, extra: Record<string, unknown> = {}) => CMD.fields(t, { ...ctx, ...extra });

describe("which task is being asked for", () => {
  it.each([
    ["Priya Sharma ko kal shaam 4 baje book karo", "book"],
    ["Book Rohit Verma tomorrow at 3 pm with Dr Ruby", "book"],
    ["naya client add karo Rahul Mehta 9876543210", "add_client"],
    ["lead add karo Sneha 9876543210", "add_lead"],
    ["add Sneha Rao 9876543210", "add_person"],
    ["Mihira ka appointment parso 11 baje shift kar do", "reschedule"],
    ["Priya Francis ka appointment cancel karo", "cancel_appt"],
    ["Priya Francis check in", "set_status"],
    ["Priya Francis ne 5000 rupaye UPI se diye", "record_payment"],
    ["Mihira ne 9,00,000 cash diye", "record_payment"],
    ["Rahul ka invoice banao LHR full body 3 sessions", "create_invoice"],
    ["पूजा शर्मा को कल शाम 5 बजे बुक करो", "book"],
  ])("%s -> %s", (text, intent) => expect(CMD.intentOf(text)).toBe(intent));

  it("does not treat questions as tasks", () => {
    for (const q of ["Is patient ne abhi tak kitne procedures le liye, kitne ki payment ho gyi and kitne amount pending hai", "aaj kitne appointments hain", "Priya ka next appointment kab hai", "How much revenue this month", "Mihira ki payment kitni baaki hai"]) expect(CMD.intentOf(q)).toBe("");
  });
});

describe("details in the sentence", () => {
  it("reads a full booking in Hinglish", () => {
    const r = f("Priya Sharma ko kal shaam 4 baje Dr. Ruby ke saath LHR full body ke liye book karo");
    expect(r).toMatchObject({ intent: "book", name: "Priya Sharma", date: "2026-12-19", time: "16:00", doctor_id: "s1", appt_for: "LHR Full Body", appt_type: "Procedure", full: false });
  });
  it("keeps a doctor's name out of the procedure and the patient's name", () => {
    const r = f("Sneha Kapoor ko kal 11 baje Dr Ruby ke saath acne ke liye book karo");
    expect(r).toMatchObject({ name: "Sneha Kapoor", doctor_id: "s1", appt_for: "Acne", appt_type: "Consultation" });
  });
  it("does not mistake a patient's surname for the doctor, nor 'hair fall' for Hairboost", () => {
    expect(f("add Sneha Rao").doctor_id).toBe("");
    expect(f("Rohit ko hair fall ke liye book karo").appt_for).toBe("Hair fall");
  });
  it("reads a payment and ignores a phone number as an amount", () => {
    expect(f("Priya Francis ne 5000 rupaye UPI se diye")).toMatchObject({ name: "Priya Francis", amount: 5000, method: "UPI" });
    expect(f("lead add karo Sneha 98765 43210 pimples")).toMatchObject({ phone: "9876543210", amount: 0, appt_for: "Acne", name: "Sneha" });
    expect(f("Mihira ne 9,00,000 cash diye").amount).toBe(900000);
    expect(f("2 hazaar").amount).toBe(2000);
  });
  it("the word 'full' inside a procedure name does not mean 'full amount'", () => {
    const r = f("LHR full body 2 sessions", { mode: "create_invoice" });
    expect(r.full).toBe(false);
    expect(r.items).toMatchObject([{ name: "LHR Full Body", qty: 2 }]);
    expect(f("poora").full).toBe(true);
  });
  it("reads invoice items and a discount", () => {
    const r = f("Rahul ka invoice banao LHR full body 3 sessions aur vitamin c serum 10% discount");
    expect(r.items.map((i) => i.name)).toEqual(["LHR Full Body", "Vitamin C Serum"]);
    expect(r.items[0].qty).toBe(3);
    expect(r.discount).toEqual({ type: "percent", value: 10 });
  });
  it("reads a status", () => {
    expect(f("Priya Francis check in").status).toBe("check-in");
    expect(f("Priya checkout karo").status).toBe("check-out");
    expect(f("Priya nahi aaye").status).toBe("no-show");
  });
});

describe("dates and times (today is Friday 18 Dec 2026)", () => {
  it.each([
    ["kal", "2026-12-19"], ["parso", "2026-12-20"], ["aaj", "2026-12-18"], ["tomorrow", "2026-12-19"], ["25 dec", "2026-12-25"], ["25th december", "2026-12-25"],
    ["5/1", "2027-01-05"], ["monday", "2026-12-21"], ["agle somvar", "2026-12-21"], ["friday", "2026-12-25"], ["कल", "2026-12-19"], ["20 tareekh", "2026-12-20"], ["2 jan 2027", "2027-01-02"],
  ])("%s", (t, d) => expect(CMD.parseDate(t, "2026-12-18")).toBe(d));
  it.each([
    ["shaam 4 baje", "16:00"], ["4 baje", "16:00"], ["subah 10 baje", "10:00"], ["11 baje", "11:00"], ["sadhe 4 baje", "16:30"], ["3:30 pm", "15:30"], ["10 am", "10:00"], ["16:45", "16:45"],
    ["dopahar 2 baje", "14:00"], ["dedh baje", "13:30"], ["dhai baje", "14:30"], ["12 baje", "12:00"], ["शाम 5 बजे", "17:00"], ["रात 8 बजे", "20:00"],
  ])("%s", (t, v) => expect(CMD.parseTime(t)).toBe(v));
  it("takes a bare number as the hour only when it was asked for", () => {
    expect(CMD.parseTime("5")).toBe("");
    expect(CMD.parseTime("5", true)).toBe("17:00");
  });
  it("ignores impossible dates", () => expect(CMD.parseDate("31 feb", "2026-12-18")).toBe(""));
});

describe("confirmation words", () => {
  it("only a plain yes confirms; a correction does not", () => {
    for (const t of ["haan", "yes", "confirm", "haan kar do", "ji theek hai", "kar do", "हाँ", "ok"]) expect(CMD.yesNo(t)).toBe("yes");
    for (const t of ["time 5 baje karo", "haan par doctor badlo", "5 baje", "Dr Ruby", "confirm but make it 5 pm"]) expect(CMD.yesNo(t)).toBe("");
  });
  it("a plain no or a stop word drops it, a correction does not", () => {
    for (const t of ["nahi", "no", "rehne do", "cancel", "chhodo", "रहने दो", "nahi chahiye"]) expect(CMD.yesNo(t)).toBe("no");
    expect(CMD.yesNo("nahi 5 baje")).toBe("");
  });
});
