import { NextResponse } from "next/server";
import { crmGuard } from "@/src/lib/crm/guard";
import { csv } from "@/src/lib/grading/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  return new NextResponse(await csv(), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="grades.csv"', "Cache-Control": "no-store" } });
}
