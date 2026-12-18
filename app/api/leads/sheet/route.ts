import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sheetRows } from "@/src/lib/wa/sheetLeads";

export const dynamic = "force-dynamic";

/** The script in the ad-leads Google Sheet posts its rows here. Needs the shared secret LEAD_SHEET_KEY. */
export async function POST(request: Request) {
  const key = process.env.LEAD_SHEET_KEY?.trim() ?? "";
  const given = request.headers.get("x-lead-key") ?? "";
  if (key.length < 16 || given.length !== key.length || !timingSafeEqual(Buffer.from(given), Buffer.from(key))) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const raw = await request.text();
  if (raw.length > 2_000_000) return NextResponse.json({ error: "TOO_LARGE" }, { status: 413 });
  let rows: unknown;
  try {
    rows = (JSON.parse(raw) as { rows?: unknown }).rows;
  } catch {
    return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  }
  if (!Array.isArray(rows) || !rows.every(Array.isArray)) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  try {
    return NextResponse.json(await sheetRows(rows.slice(0, 5000) as unknown[][]));
  } catch (e) {
    console.error("[lead sheet]", e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}
