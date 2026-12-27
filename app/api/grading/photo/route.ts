import { NextResponse } from "next/server";
import { crmGuard } from "@/src/lib/crm/guard";
import { image } from "@/src/lib/grading/store";

export const dynamic = "force-dynamic";

/** Staff only: these are face photos. */
export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  const q = new URL(request.url).searchParams;
  const data = await image(q.get("chart") ?? q.get("id") ?? "", q.has("chart"));
  if (!data) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(data), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
