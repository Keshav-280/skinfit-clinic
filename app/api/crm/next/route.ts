import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { isCounter } from "@/src/lib/crm/rules";
import { crmNextNumber } from "@/src/lib/crm/store";

export const dynamic = "force-dynamic";

/** Next client / invoice / purchase number. One shared counter so two people never get the same one. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
  if (!body || !isCounter(body.name)) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  try {
    return NextResponse.json({ value: await crmNextNumber(body.name) }, { headers: noStore });
  } catch (e) {
    console.error("[crm next]", e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}
