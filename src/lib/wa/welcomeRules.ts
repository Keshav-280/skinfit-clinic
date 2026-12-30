/** The welcome message staff chose for new leads. Off until switched on. */
export type Welcome = { on: boolean; template: string; language: string; values: string[]; image: string; text: string };

export function welcomeSettings(saved: unknown): Welcome {
  const s = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const template = typeof s.template === "string" && /^[a-z0-9_]{1,200}$/.test(s.template) ? s.template : "";
  return {
    on: s.on === true && template !== "",
    template,
    language: typeof s.language === "string" && /^[a-z]{2}(_[A-Z]{2})?$/.test(s.language) ? s.language : "en",
    values: Array.isArray(s.values) ? s.values.slice(0, 10).map((v) => (typeof v === "string" ? v.slice(0, 300) : "")) : [],
    image: typeof s.image === "string" && /^https:\/\/\S{1,500}$/.test(s.image) ? s.image : "",
    text: typeof s.text === "string" ? s.text.slice(0, 1100) : "",
  };
}

/** {name} and {concern} in the blanks stand for the new lead's first name and concern. */
export const welcomeFill = (values: string[], name: string, concern: string) => values.map((v) => v.replaceAll("{name}", name).replaceAll("{concern}", concern));
