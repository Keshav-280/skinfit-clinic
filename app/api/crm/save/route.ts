import { after, NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { parseOps } from "@/src/lib/crm/rules";
import { appointmentsBefore, bookingMessages } from "@/src/lib/crm/reminders";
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
    const appts = parsed.ops.flatMap((o) => (o.c === "appointments" && o.op === "put" ? [{ id: o.id, data: o.data as Record<string, unknown> }] : []));
    // a failure here must never stop a save: without the old state no message goes out
    const before = await appointmentsBefore(appts.map((a) => a.id)).catch(() => null);
    const results = await crmApplyOps(parsed.ops, g.userId);
    const saved = appts.filter((a) => results.some((r) => r.c === "appointments" && r.id === a.id && r.status === "ok"));
    if (before && saved.length) after(() => bookingMessages(before, saved).catch((e) => console.error("[wa booking message]", e)));
    return NextResponse.json({ results }, { headers: noStore });
  } catch (e) {
    console.error("[crm save]", e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}
