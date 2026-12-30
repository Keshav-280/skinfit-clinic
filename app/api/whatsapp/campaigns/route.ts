import { after, NextResponse } from "next/server";
import { kaiceoAudience } from "@/src/lib/crm/audience";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { filled } from "@/src/lib/crm/templateRules";
import { campaignTitle } from "@/src/lib/wa/oldCampaigns";
import { approvedOptions } from "@/src/lib/wa/options";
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
  // Kaiceo picks from its own leads and clients; the test page from its test list
  const groups = Array.isArray(b.groups) ? b.groups.filter((s): s is string => typeof s === "string") : null;
  const people = groups ? await kaiceoAudience(groups, MAX_PER_SEND) : await campaignAudience(stages, MAX_PER_SEND);
  const blanks = Array.isArray(b.blanks) ? b.blanks.filter((s): s is string => typeof s === "string" && s.trim() !== "").slice(0, 10).map((s) => s.replace(/\s+/g, " ").trim().slice(0, 200)) : undefined;
  const headerImage = typeof b.headerImage === "string" && /^https:\/\/\S{1,500}$/.test(b.headerImage.trim()) ? b.headerImage.trim() : undefined;
  if (b.action === "count") return NextResponse.json({ count: people.length, max: MAX_PER_SEND });
  const given = typeof b.name === "string" ? b.name.trim().slice(0, 80) : "";
  const template = typeof b.template === "string" ? b.template.trim() : "";
  const language = typeof b.language === "string" && /^[a-z]{2}(_[A-Z]{2})?$/.test(b.language) ? b.language : "en";
  if (b.action !== "send" || !/^[a-z0-9_]{1,100}$/.test(template) || !people.length) return NextResponse.json({ error: "BAD_REQUEST", message: "Choose a message and an audience." }, { status: 400 });
  // keep the words and the picture, so the history shows what people received
  const option = (await approvedOptions().catch(() => [])).find((o) => o.template === template && o.language === language);
  const body = option ? filled(option, blanks ?? []) : "";
  const id = await createCampaign(given || campaignTitle(body) || template, template, people.length, body, headerImage ?? "");
  after(() => runCampaign(id, { template, language, withName: b.withName === true, blanks, headerImage }, people).catch((e) => console.error("[wa campaign]", e)));
  return NextResponse.json({ ok: true, count: people.length });
}
