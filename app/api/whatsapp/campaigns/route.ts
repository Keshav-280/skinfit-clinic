import { after, NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { runCampaign } from "@/src/lib/wa/campaigns";
import { LEAD_STAGES } from "@/src/lib/wa/core";
import { campaignAudience, createCampaign, listCampaigns } from "@/src/lib/wa/store";

export const dynamic = "force-dynamic";

const MAX_PER_SEND = 200;

export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  return NextResponse.json({ campaigns: await listCampaigns() }, { headers: noStore });
}

/** Counts the audience, or sends an approved template to it. Each send costs money, so staff confirm first. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const stages = (Array.isArray(b.stages) ? b.stages : []).filter((s): s is string => (LEAD_STAGES as readonly unknown[]).includes(s));
  const people = await campaignAudience(stages, MAX_PER_SEND);
  if (b.action === "count") return NextResponse.json({ count: people.length, max: MAX_PER_SEND });
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 80) : "";
  const template = typeof b.template === "string" ? b.template.trim() : "";
  const language = typeof b.language === "string" && /^[a-z]{2}(_[A-Z]{2})?$/.test(b.language) ? b.language : "en";
  if (b.action !== "send" || !name || !/^[a-z0-9_]{1,100}$/.test(template) || !people.length) return NextResponse.json({ error: "BAD_REQUEST", message: "Give a name, an approved template name and an audience." }, { status: 400 });
  const id = await createCampaign(name, template, people.length);
  after(() => runCampaign(id, { template, language, withName: b.withName === true }, people).catch((e) => console.error("[wa campaign]", e)));
  return NextResponse.json({ ok: true, count: people.length });
}
