import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { crmBootstrap } from "@/src/lib/crm/store";

export const dynamic = "force-dynamic";

/** Everything the clinic CRM screen needs when it opens. Staff only. */
export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  try {
    return NextResponse.json(await crmBootstrap(), { headers: noStore });
  } catch (e) {
    console.error("[crm bootstrap]", e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}
