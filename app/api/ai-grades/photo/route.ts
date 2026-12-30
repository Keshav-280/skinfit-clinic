import { NextResponse } from "next/server";
import { scanPhoto } from "@/src/lib/aiGrade/store";
import { crmGuard } from "@/src/lib/crm/guard";

export const dynamic = "force-dynamic";

/** Staff only: these are face photos. */
export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  const data = await scanPhoto(new URL(request.url).searchParams.get("key") ?? "");
  if (!data) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(data), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}
