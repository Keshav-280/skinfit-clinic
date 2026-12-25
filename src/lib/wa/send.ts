import "server-only";

/**
 * Sends a plain text WhatsApp message. Uses 360dialog when WA_360_API_KEY is set, otherwise Meta's
 * Cloud API directly (WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN). Keys are never logged.
 */
export type TextSendResult = { ok: true; messageId: string } | { ok: false; detail: string };

/* WA_* first, so the chat number can differ from the one already used for reminders */
const metaNumberId = () => process.env.WA_PHONE_NUMBER_ID?.trim() || process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
const metaToken = () => process.env.WA_ACCESS_TOKEN?.trim() || process.env.WHATSAPP_ACCESS_TOKEN?.trim();
const version = () => process.env.WHATSAPP_API_VERSION?.trim() || "v21.0";

function endpoint(): { url: string; headers: Record<string, string> } | null {
  const d360 = process.env.WA_360_API_KEY?.trim();
  if (d360) return { url: "https://waba-v2.360dialog.io/messages", headers: { "D360-API-KEY": d360 } };
  const id = metaNumberId(), token = metaToken();
  if (!id || !token) return null;
  return { url: `https://graph.facebook.com/${version()}/${id}/messages`, headers: { Authorization: `Bearer ${token}` } };
}

export const waConnected = () => endpoint() !== null;

export const sendText = (to: string, text: string) => post(to, { type: "text", text: { body: text } });

/** An approved template: the only message the clinic may send first. */
export const sendTemplate = (to: string, name: string, language: string, values: string[]) =>
  post(to, { type: "template", template: { name, language: { code: language }, components: values.length ? [{ type: "body", parameters: values.map((v) => ({ type: "text", text: v })) }] : [] } });

export const sendDocument = (to: string, link: string, filename: string) => post(to, { type: "document", document: { link, filename } });

/** A photo, voice note or file someone sent us (Meta direct only). */
export async function fetchMedia(mediaId: string): Promise<{ body: ArrayBuffer; type: string } | null> {
  const token = metaToken();
  if (!token) return null;
  const headers = { Authorization: `Bearer ${token}` };
  try {
    const info = await fetch(`https://graph.facebook.com/${version()}/${encodeURIComponent(mediaId)}`, { headers, signal: AbortSignal.timeout(15_000) });
    const { url, mime_type } = (await info.json()) as { url?: string; mime_type?: string };
    if (!info.ok || !url || !/^https:\/\/[^/]*\.(fbsbx\.com|fbcdn\.net|facebook\.com|whatsapp\.net)\//.test(url)) return null;
    const file = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
    if (!file.ok) return null;
    return { body: await file.arrayBuffer(), type: mime_type || "application/octet-stream" };
  } catch {
    return null;
  }
}

async function post(to: string, message: Record<string, unknown>): Promise<TextSendResult> {
  const e = endpoint();
  if (!e) return { ok: false, detail: "WhatsApp is not connected yet." };
  try {
    const res = await fetch(e.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...e.headers },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, ...message }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as { messages?: Array<{ id?: string }>; error?: { message?: string } };
    const id = body.messages?.[0]?.id;
    if (res.ok && id) return { ok: true, messageId: id };
    return { ok: false, detail: body.error?.message || `WhatsApp refused the message (${res.status}).` };
  } catch {
    return { ok: false, detail: "Could not reach WhatsApp." };
  }
}
