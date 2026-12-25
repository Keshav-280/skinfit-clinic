import { NextResponse } from "next/server";
import { crmGuard } from "@/src/lib/crm/guard";
import { grexaLead, grexaMessage } from "@/src/lib/wa/grexaImport";
import { importLeads, importMessages } from "@/src/lib/wa/store";

export const dynamic = "force-dynamic";

const present = <T>(x: T | null): x is T => x !== null;

/** Takes the old history in small pieces. Staff only; safe to run twice. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  const body = (await request.json().catch(() => null)) as { leads?: Array<{ row: unknown; stage: string }>; messages?: Array<{ m: unknown; phone: string; name: string }> } | null;
  if (!body || (body.leads?.length ?? 0) > 200 || (body.messages?.length ?? 0) > 400) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  try {
    const leads = await importLeads((body.leads ?? []).map((l) => grexaLead(l.row, l.stage)).filter(present));
    const messages = await importMessages((body.messages ?? []).map((x) => grexaMessage(x.m, x.phone, x.name)).filter(present));
    return NextResponse.json({ leads, messages });
  } catch (e) {
    console.error("[wa import]", e);
    return NextResponse.json({ error: "SERVER_ERROR", message: "Import failed" }, { status: 500 });
  }
}
