import type { OldCampaign } from "@/src/lib/wa/store";

/** Reading campaigns out of the Grexa export, and naming our own. Pure. */
export function campaignTitle(body: string): string {
  return (body.split("\n").find((l) => l.trim()) ?? "").replace(/[*_~]/g, "").trim().slice(0, 70);
}

/** Only Grexa's own file servers: the server must never be made to fetch any other address. */
export function grexaPicture(address: unknown): string | null {
  if (typeof address !== "string" || address.length > 1000) return null;
  try {
    const u = new URL(address);
    return u.protocol === "https:" && !u.port && /^(user|crm)-service-cdn\.grexa\.ai$/.test(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}

export function cleanOld(raw: unknown): OldCampaign | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const count = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
  const oldId = text(r.oldId, 40);
  const at = Date.parse(text(r.sentAt, 40));
  if (!/^[a-f0-9]{12,40}$/i.test(oldId) || !Number.isFinite(at)) return null;
  // Grexa's own name blank reads better as ours
  const body = text(r.text, 1500).replace(/\{\{\s*customer(First)?Name\s*\}\}/gi, "{name}").replace(/\{\{\s*([A-Za-z_]+)\s*\}\}/g, "{$1}");
  return { oldId, name: text(r.name, 80) || campaignTitle(body) || "Campaign", body, sentAt: new Date(at).toISOString(), total: count(r.total), delivered: count(r.delivered), read: count(r.read), cost: Math.max(0, Number(r.cost) || 0), leads: count(r.leads) };
}
