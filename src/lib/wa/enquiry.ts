/** The public enquiry form: what is accepted. Pure, so it can be tested. */
export const ENQUIRY_CONCERNS = ["Acne or acne scars", "Pigmentation or dark spots", "Laser hair reduction", "Anti-ageing or wrinkles", "Hair thinning or hair fall", "Weight loss or sculpting", "Something else"] as const;
export const ENQUIRY_CLINICS = ["Koramangala 3rd Block", "Richmond Road (CBD)"] as const;

export type Enquiry = { name: string; phone: string; concern: string; clinic: string; whatsappOk: boolean };

export function parseEnquiry(body: unknown): { ok: true; value: Enquiry } | { ok: false; error: string } {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.replace(/\s+/g, " ").trim() : "";
  if (name.length < 2 || name.length > 60 || !/^[\p{L}\p{M} .'-]+$/u.test(name)) return { ok: false, error: "Please enter your name." };
  let digits = typeof b.phone === "string" ? b.phone.replace(/\D/g, "") : "";
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return { ok: false, error: "Please enter a 10-digit mobile number." };
  const concern = ENQUIRY_CONCERNS.find((c) => c === b.concern);
  if (!concern) return { ok: false, error: "Please choose what you need help with." };
  const clinic = ENQUIRY_CLINICS.find((c) => c === b.clinic);
  if (!clinic) return { ok: false, error: "Please choose a clinic." };
  return { ok: true, value: { name, phone: digits, concern, clinic, whatsappOk: b.whatsappOk === true } };
}
