import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { LEAD_STAGES } from "@/src/lib/wa/core";
import { listLeads, setLead } from "@/src/lib/wa/store";

export const dynamic = "force-dynamic";

/** The list of leads. Staff only. */
export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  return NextResponse.json({ leads: await listLeads() }, { headers: noStore });
}

/** Staff move a person to another stage or add a note. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const phone = typeof b.phone === "string" ? b.phone.replace(/\D/g, "").slice(-10) : "";
  const stage = (LEAD_STAGES as readonly unknown[]).includes(b.stage) ? (b.stage as string) : undefined;
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 500) : "";
  if (phone.length !== 10 || (!stage && !note)) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  await setLead(phone, { stage, note });
  return NextResponse.json({ ok: true });
}
