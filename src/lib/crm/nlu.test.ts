import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Parse = { lang: string; facets: string[]; period: string | null; pronoun: boolean; phone: string; nameTokens: string[]; list: boolean };
type Nlu = { parse: (t: string) => Parse; skeleton: (w: string) => string; soundsLike: (a: string, b: string) => number };
// the reader is a plain browser script with no outside dependencies
const NLU = new Function(readFileSync(join(process.cwd(), "crm/js/06-nlu.js"), "utf8") + "\nreturn NLU;")() as Nlu;

const has = (p: Parse, ...f: string[]) => f.forEach((x) => expect(p.facets).toContain(x));

describe("clinic question reader", () => {
  it("understands the founder's own Hinglish example", () => {
    const p = NLU.parse("Is patient ne abhi tak kitne procedures le liye, kitne ki payment ho gyi and kitne amount pending hai");
    has(p, "procedures", "paid", "pending");
    expect(p.pronoun).toBe(true);
    expect(p.lang).toBe("hl");
    expect(p.nameTokens).toEqual([]);
  });
  it("understands the same question in Hindi (Devanagari)", () => {
    const p = NLU.parse("इस मरीज़ ने अब तक कितने प्रोसीजर लिए, कितनी पेमेंट हो गई और कितना बकाया है");
    has(p, "procedures", "paid", "pending");
    expect(p.pronoun).toBe(true);
    expect(p.lang).toBe("hi");
    expect(p.nameTokens).toEqual([]);
  });
  it("understands the same question in English", () => {
    const p = NLU.parse("How many procedures has this patient taken, how much has she paid and what is pending?");
    has(p, "procedures", "paid", "pending");
    expect(p.pronoun).toBe(true);
    expect(p.lang).toBe("en");
  });
  it("picks out a spoken name in Roman or Devanagari", () => {
    expect(NLU.parse("Priya Francis ka next appointment kab hai").nameTokens).toEqual(["priya", "francis"]);
    expect(NLU.parse("Priya Francis ka next appointment kab hai").facets).toContain("next");
    const hi = NLU.parse("प्रिया फ्रांसिस की पेमेंट कितनी बाकी है");
    has(hi, "pending");
    expect(hi.nameTokens).toEqual(["प्रिया", "फ्रांसिस"]);
  });
  it("matches a Devanagari name to the Roman name in the records", () => {
    expect(NLU.skeleton("प्रिया")).toBe(NLU.skeleton("Priya"));
    expect(NLU.soundsLike("प्रिया", "Priya")).toBeGreaterThan(0);
    expect(NLU.soundsLike("फ्रांसिस", "Francis")).toBeGreaterThan(0);
    expect(NLU.soundsLike("राहुल", "Rahul")).toBeGreaterThan(0);
    expect(NLU.soundsLike("Priya", "Pooja")).toBe(0);
  });
  it("reads questions about the whole clinic", () => {
    const a = NLU.parse("aaj kitne appointments hain");
    has(a, "appointments");
    expect(a.period).toBe("today");
    expect(a.nameTokens).toEqual([]);
    const r = NLU.parse("is mahine ka revenue kitna hua");
    has(r, "revenue");
    expect(r.period).toBe("month");
    has(NLU.parse("kitne leads hain"), "leads");
    has(NLU.parse("कुल कितनी पेमेंट पेंडिंग है"), "pending");
    expect(NLU.parse("kal ke appointments").period).toBe("tomorrow");
    expect(NLU.parse("kal kitni payment aayi thi").period).toBe("yesterday");
  });
  it("reads typing slips and different spellings", () => {
    has(NLU.parse("is patient ka pendng amount bata"), "pending");
    has(NLU.parse("iska baki paisa kitna hai"), "pending");
    has(NLU.parse("uske kitne sessions ho chuke hain"), "procedures");
    has(NLU.parse("kitne baar aaye hain ye"), "visits");
    has(NLU.parse("phone number batao"), "phone");
  });
  it("sees a phone number and treats a plain name as a search", () => {
    expect(NLU.parse("9902327657").phone).toBe("9902327657");
    expect(NLU.parse("९९०२३२७६५७").phone).toBe("9902327657");
    const plain = NLU.parse("Priya Francis");
    expect(plain.facets).toEqual([]);
    expect(plain.nameTokens).toEqual(["priya", "francis"]);
  });

  it("tells similar-sounding names apart and does not match unrelated ones", () => {
    const best = NLU.soundsLike("मिहिरा", "Mihira");
    expect(best).toBeGreaterThan(NLU.soundsLike("मिहिरा", "Maria") + 0.25);
    expect(best).toBeGreaterThan(NLU.soundsLike("मिहिरा", "Mayura") + 0.25);
    expect(NLU.soundsLike("Zzzzz", "Jai")).toBe(0);
    expect(NLU.soundsLike("कोकिला", "Kokila")).toBeGreaterThan(3);
  });
  it("does not take question words for a name", () => {
    const p = NLU.parse("which products are low in stock");
    expect(p.facets).toContain("stock");
    expect(p.nameTokens).toEqual([]);
  });
});
