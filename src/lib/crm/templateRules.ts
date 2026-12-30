import { BLANKS, type Blank, type Message } from "@/src/lib/crm/reminderRules";

/**
 * Turns WhatsApp templates into messages staff can read and pick, and what staff write into a new template.
 * The sample value given for each blank says what it holds (the names the clinic's older templates use).
 */
const SAMPLE: Record<Blank, string> = { name: "customerFirstName", clinic: "orgName", date: "bookingDate", time: "bookingTime", address: "orgLocationAddress", phone: "locationPhone" };
const KIND = new Map<string, Blank>([...BLANKS.map((b) => [SAMPLE[b], b] as [string, Blank]), ["customerName", "name"]]);

type Component = { type?: string; format?: string; text?: string; example?: { body_text?: string[][] } };
export type MetaTemplate = { name?: string; language?: string; status?: string; category?: string; components?: Component[] };
export type Choice = Message & { status: string };

/** A template as a choice for appointment messages, or null when this system could not fill it. */
export function toChoice(t: MetaTemplate): Choice | null {
  if (!t.name || String(t.category).toUpperCase() !== "UTILITY") return null;
  const parts = t.components ?? [];
  const body = parts.find((c) => c.type?.toUpperCase() === "BODY");
  // a picture or video on top would need a file with every send
  if (!body?.text || parts.some((c) => c.type?.toUpperCase() === "HEADER" && c.format && c.format.toUpperCase() !== "TEXT")) return null;
  if (parts.some((c) => c.type?.toUpperCase() === "HEADER" && /\{\{/.test(c.text ?? ""))) return null;
  const found = [...body.text.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
  const count = found.length ? Math.max(...found) : 0;
  if (/\{\{[^\d}]/.test(body.text)) return null; // named blanks
  const samples = body.example?.body_text?.[0] ?? [];
  const blanks: Blank[] = [];
  for (let i = 0; i < count; i++) {
    const kind = KIND.get(samples[i] ?? "");
    if (!kind) return null;
    blanks.push(kind);
  }
  const text = body.text.replace(/\{\{(\d+)\}\}/g, (_, n) => `{${blanks[Number(n) - 1]}}`);
  return { template: t.name, language: t.language || "en", status: String(t.status ?? ""), blanks, text };
}

/** What staff wrote, with {name} and so on, as the request that asks Meta to approve it. */
export function toNewTemplate(written: string, stamp: number): { body: Record<string, unknown> } | { error: string } {
  const text = written.replace(/\r/g, "").trim();
  if (text.length < 20) return { error: "Write the whole message (at least 20 characters)." };
  if (text.length > 900) return { error: "Keep the message under 900 characters." };
  if (/\{\{/.test(text)) return { error: "Use single brackets, such as {name}." };
  const used: Blank[] = [];
  let unknown = "";
  const body = text.replace(/\{([^{}]*)\}/g, (whole, word) => {
    const b = String(word).trim().toLowerCase() as Blank;
    if (!(BLANKS as readonly string[]).includes(b)) {
      unknown = whole;
      return whole;
    }
    used.push(b);
    return `{{${used.length}}}`;
  });
  if (unknown) return { error: `${unknown} is not something I can fill. Use {name}, {date}, {time}, {address}, {phone} or {clinic}.` };
  // Meta refuses a template that starts or ends with a blank
  if (/^\{\{\d+\}\}/.test(body) || /\{\{\d+\}\}[.!?]?$/.test(body)) return { error: "The message cannot start or end with a blank. Add a few words there." };
  return {
    body: {
      name: `kaiceo_${stamp.toString(36)}`,
      language: "en",
      category: "UTILITY",
      components: [{ type: "BODY", text: body, ...(used.length ? { example: { body_text: [used.map((b) => SAMPLE[b])] } } : {}) }],
    },
  };
}
