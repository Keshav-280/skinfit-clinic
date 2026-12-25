import { NextResponse } from "next/server";
import { runFollowUps } from "@/src/lib/wa/followups";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, ...(await runFollowUps()) });
  } catch (e) {
    console.error("[wa followup]", e);
    return NextResponse.json({ error: "CRON_FAILED" }, { status: 500 });
  }
}
