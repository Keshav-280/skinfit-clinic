import "server-only";
import type { MetaTemplate } from "@/src/lib/crm/templateRules";

/** Lists and submits message templates through Dualhook's runtime API. */
const BASE = "https://api.dualhook.com/v25.0";
const account = () => process.env.WA_WABA_ID?.trim() || "2235245963687530";

function auth(): Record<string, string> {
  const key = process.env.WA_DUALHOOK_KEY?.trim();
  if (!key) throw new Error("WhatsApp is not connected yet.");
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
}

async function call(url: string, init: RequestInit) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  const body = (await res.json().catch(() => ({}))) as { data?: MetaTemplate[]; paging?: { cursors?: { after?: string }; next?: string }; error?: { message?: string; error_user_msg?: string } };
  if (!res.ok) throw new Error(body.error?.error_user_msg || body.error?.message || `WhatsApp answered ${res.status}.`);
  return body;
}

export async function listTemplates(): Promise<MetaTemplate[]> {
  const all: MetaTemplate[] = [];
  let after = "";
  for (let page = 0; page < 10; page++) {
    const body = await call(`${BASE}/${account()}/message_templates?fields=name,language,status,category,components&limit=100${after ? "&after=" + encodeURIComponent(after) : ""}`, { headers: auth() });
    all.push(...(body.data ?? []));
    after = body.paging?.cursors?.after ?? "";
    if (!after || (body.data ?? []).length < 100) break;
  }
  return all;
}

export async function submitTemplate(template: Record<string, unknown>): Promise<void> {
  await call(`${BASE}/${account()}/message_templates`, { method: "POST", headers: auth(), body: JSON.stringify(template) });
}
