import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { listLeads } from "@/src/lib/wa/store";

export const dynamic = "force-dynamic";

/** The test list of leads. Staff only. */
export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  return NextResponse.json({ leads: await listLeads() }, { headers: noStore });
}
