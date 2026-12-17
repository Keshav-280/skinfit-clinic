/**
 * Sends a template message through Meta's WhatsApp Cloud API, directly (no middle company).
 * Needs WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN on the server. Never logs the token or a
 * full phone number.
 */
import { WA_TEMPLATES, templateName, type WaTemplateKey } from "@/src/lib/whatsapp/templates";

const apiVersion = () => process.env.WHATSAPP_API_VERSION?.trim() || "v21.0";

export function whatsappConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() && process.env.WHATSAPP_ACCESS_TOKEN?.trim());
}

/** Digits only, with the country code (Meta wants no plus sign). Null unless it looks like a real number. */
export function toWhatsAppNumber(countryCode: string | null | undefined, phone: string | null | undefined): string | null {
  const national = (phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  const cc = (countryCode?.trim() || "+91").replace(/\D/g, "");
  if (!cc || national.length < 7) return null;
  // Indian numbers are ten digits; anything else cannot be a mobile we can message.
  if (cc === "91" && national.length !== 10) return null;
  const full = `${cc}${national}`;
  return full.length >= 10 && full.length <= 15 ? full : null;
}

export const maskNumber = (n: string) => (n.length > 4 ? `${"*".repeat(n.length - 4)}${n.slice(-4)}` : "****");

/** The JSON Meta expects for a template message. */
export function buildTemplatePayload(to: string, key: WaTemplateKey, values: string[], env: Record<string, string | undefined> = process.env) {
  const t = WA_TEMPLATES[key];
  return {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name: templateName(key, env),
      language: { code: t.language },
      components: [{ type: "body", parameters: values.map((text) => ({ type: "text", text })) }],
    },
  };
}

export type WaSendResult =
  | { ok: true; messageId: string }
  | { ok: false; reason: "NOT_CONFIGURED" | "REJECTED" | "NETWORK"; detail?: string };

export async function sendTemplateMessage(to: string, key: WaTemplateKey, values: string[]): Promise<WaSendResult> {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  if (!phoneNumberId || !accessToken) return { ok: false, reason: "NOT_CONFIGURED" };
  try {
    const res = await fetch(`https://graph.facebook.com/${apiVersion()}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(buildTemplatePayload(to, key, values)),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string; code?: number };
    };
    const id = body.messages?.[0]?.id;
    if (res.ok && id) return { ok: true, messageId: id };
    return { ok: false, reason: "REJECTED", detail: `${res.status} ${body.error?.code ?? ""} ${body.error?.message ?? ""}`.trim() };
  } catch (e) {
    return { ok: false, reason: "NETWORK", detail: e instanceof Error ? e.message : String(e) };
  }
}
