import { NextResponse } from "next/server";
import { crmGuard } from "@/src/lib/crm/guard";
import { campaignPicture } from "@/src/lib/wa/store";

export const dynamic = "force-dynamic";

/** The picture or video of a past campaign. Staff only. */
export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  const id = Number(new URL(request.url).searchParams.get("id"));
  const file = Number.isInteger(id) && id > 0 ? await campaignPicture(id) : null;
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(file.data), { headers: { "Content-Type": file.type, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
