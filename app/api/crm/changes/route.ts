import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { crmChanges } from "@/src/lib/crm/store";

export const dynamic = "force-dynamic";

/** What changed since the caller last looked (the screens ask every few seconds). Staff only. */
export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  const since = Number(new URL(request.url).searchParams.get("since") ?? "0");
  if (!Number.isFinite(since) || since < 0) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  try {
    return NextResponse.json(await crmChanges(Math.floor(since)), { headers: noStore });
  } catch (e) {
    console.error("[crm changes]", e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}
