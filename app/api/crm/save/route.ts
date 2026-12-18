import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { parseOps } from "@/src/lib/crm/rules";
import { crmApplyOps } from "@/src/lib/crm/store";

export const dynamic = "force-dynamic";

/** Saves changed records. Each one is refused (not overwritten) if someone else changed it first. Staff only. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  }
  const parsed = parseOps(body);
  if (!parsed.ok) return NextResponse.json({ error: "BAD_REQUEST", message: parsed.error }, { status: 400 });
  try {
    return NextResponse.json({ results: await crmApplyOps(parsed.ops, g.userId) }, { headers: noStore });
  } catch (e) {
    console.error("[crm save]", e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}
