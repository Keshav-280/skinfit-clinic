import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { MAX_SHARE_BYTES, SHARE_DAYS, createSharedInvoice, sharedInvoicePage } from "@/src/lib/crm/share";
import { publicAppOriginFromRequest } from "@/src/lib/publicAppOrigin";

export const dynamic = "force-dynamic";

/** Staff press "Send to client" on an invoice: store a copy and hand back a link to it. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  const body = (await request.json().catch(() => null)) as { no?: unknown; html?: unknown; css?: unknown } | null;
  const no = typeof body?.no === "string" ? body.no.trim() : "";
  const html = typeof body?.html === "string" ? body.html : "";
  const css = typeof body?.css === "string" ? body.css : "";
  if (!no || !html.includes("idoc")) return NextResponse.json({ error: "BAD_REQUEST", message: "Nothing to share." }, { status: 400 });
  if (html.length + css.length > MAX_SHARE_BYTES) return NextResponse.json({ error: "TOO_BIG", message: "This invoice is too large to share." }, { status: 413 });
  try {
    const token = await createSharedInvoice(no, sharedInvoicePage(no, html, css));
    const origin = publicAppOriginFromRequest(request) ?? new URL(request.url).origin;
    return NextResponse.json({ url: `${origin}/inv/${token}`, days: SHARE_DAYS }, { headers: noStore });
  } catch (e) {
    console.error("[crm share]", e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}
