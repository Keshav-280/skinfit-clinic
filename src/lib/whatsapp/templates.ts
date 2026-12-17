/**
 * The WhatsApp messages the app sends. Each one is a template Meta must approve before it can be
 * used, so the exact wording lives here: this file is what gets submitted in WhatsApp Manager.
 * Messages are kept generic on purpose: no scores, no health details, only a link or a time.
 * Pure module.
 */
export type WaTemplateKey = "report_ready" | "appointment_reminder";

export type WaTemplate = {
  key: WaTemplateKey;
  /** The name registered with Meta (lower case and underscores). Can be overridden by an env var. */
  name: string;
  language: string;
  /** UTILITY messages are the cheap kind: a message about something the patient already has or booked. */
  category: "UTILITY";
  /** The text to submit. {{1}}, {{2}} are filled in order from `params`. */
  body: string;
  /** What each {{n}} stands for, in order. */
  params: readonly string[];
  /** Example values Meta asks for when the template is submitted. */
  example: readonly string[];
  envName: string;
};

export const WA_TEMPLATES: Record<WaTemplateKey, WaTemplate> = {
  report_ready: {
    key: "report_ready",
    name: "skinfit_report_ready",
    language: "en",
    category: "UTILITY",
    body: "Hi {{1}}, your SkinFit Wellness skin report is ready.\n\nOpen your report here: {{2}}\n\nSkinFit Wellness",
    params: ["name", "link"],
    example: ["Asha", "https://my.skinfitwellness.in/dashboard"],
    envName: "WHATSAPP_TEMPLATE_REPORT_READY",
  },
  appointment_reminder: {
    key: "appointment_reminder",
    name: "skinfit_appointment_reminder",
    language: "en",
    category: "UTILITY",
    body: "Hi {{1}}, this is a reminder of your appointment at SkinFit Wellness on {{2}} at {{3}}. If you need to change it, please reply to this message.",
    params: ["name", "date", "time"],
    example: ["Asha", "Monday, 21 December", "11:30 am"],
    envName: "WHATSAPP_TEMPLATE_APPOINTMENT_REMINDER",
  },
};

/** Meta rejects new lines, tabs and runs of spaces inside a template value, and caps its length. */
export function cleanParam(value: unknown, max = 200): string {
  return String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, max);
}

/** The ordered values for a template, or null when one is missing. */
export function templateValues(key: WaTemplateKey, values: Record<string, string>): string[] | null {
  const out: string[] = [];
  for (const p of WA_TEMPLATES[key].params) {
    const v = cleanParam(values[p]);
    if (!v) return null;
    out.push(v);
  }
  return out;
}

/** The registered name for a template: the env override if set, else the default. */
export function templateName(key: WaTemplateKey, env: Record<string, string | undefined> = process.env): string {
  const t = WA_TEMPLATES[key];
  return env[t.envName]?.trim() || t.name;
}

/** What the patient will read, for logs and the staff view. */
export function renderTemplate(key: WaTemplateKey, values: string[]): string {
  return WA_TEMPLATES[key].body.replace(/\{\{(\d+)\}\}/g, (_, n: string) => values[Number(n) - 1] ?? "");
}
