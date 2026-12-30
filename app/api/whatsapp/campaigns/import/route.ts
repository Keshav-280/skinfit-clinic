import { NextResponse } from "next/server";
import { crmGuard } from "@/src/lib/crm/guard";
import { cleanOld, grexaPicture } from "@/src/lib/wa/oldCampaigns";
import { addOldCampaign, oldCampaignIds } from "@/src/lib/wa/store";

export const dynamic = "force-dynamic";

const MAX_BYTES = 16_000_000;

async function fetchPicture(address: unknown): Promise<{ type: string; data: Buffer } | null> {
  const url = grexaPicture(address);
  if (!url) return null;
  try {
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, redirect: "error", signal: AbortSignal.timeout(30_000) });
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!res.ok || !/^(image\/(jpeg|png|webp)|video\/mp4)$/.test(type) || Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
    const data = Buffer.from(await res.arrayBuffer());
    return data.length <= MAX_BYTES ? { type, data } : null;
  } catch {
    return null;
  }
}

/** Keeps the campaigns that were sent from Grexa, with their pictures. Staff only; safe to run again. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  const body = (await request.json().catch(() => null)) as { campaigns?: unknown[] } | null;
  if (!Array.isArray(body?.campaigns) || body.campaigns.length > 10) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  const have = new Set(await oldCampaignIds());
  let added = 0, noPicture = 0;
  for (const raw of body.campaigns) {
    const c = cleanOld(raw);
    if (!c || have.has(c.oldId)) continue;
    const picture = await fetchPicture((raw as { picture?: unknown }).picture);
    if (await addOldCampaign(c, picture)) {
      added++;
      if (!picture) noPicture++;
    }
  }
  return NextResponse.json({ added, noPicture });
}
