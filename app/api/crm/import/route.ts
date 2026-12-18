import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { CRM_COUNTERS, isCollection, MAX_OPS_PER_REQUEST } from "@/src/lib/crm/rules";
import { crmFinishImport, crmImportChunk } from "@/src/lib/crm/store";

export const dynamic = "force-dynamic";

/**
 * One-time copy of the old (Cliniceo) data. Works only until the import is finished, so it cannot
 * overwrite live data later. Staff only.
 * Body: { c, records } to add a batch, or { finish: true, counters } to close the import.
 */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  try {
    if (body.finish === true) {
      const counters: Record<string, number> = {};
      const raw = (body.counters ?? {}) as Record<string, unknown>;
      for (const name of CRM_COUNTERS) if (typeof raw[name] === "number") counters[name] = raw[name] as number;
      const r = await crmFinishImport(counters);
      return "error" in r ? NextResponse.json(r, { status: 409 }) : NextResponse.json(r, { headers: noStore });
    }
    if (!isCollection(body.c) || !Array.isArray(body.records) || body.records.length > MAX_OPS_PER_REQUEST) {
      return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
    }
    const r = await crmImportChunk(body.c, body.records as Record<string, unknown>[], g.userId);
    return "error" in r ? NextResponse.json(r, { status: 409 }) : NextResponse.json(r, { headers: noStore });
  } catch (e) {
    console.error("[crm import]", e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}
