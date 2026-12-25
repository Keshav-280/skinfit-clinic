import { NextResponse } from "next/server";
import { crmGuard } from "@/src/lib/crm/guard";
import { readBrochure, saveBrochure } from "@/src/lib/wa/store";

export const dynamic = "force-dynamic";

/** Public on purpose: WhatsApp fetches the brochure from here. It is marketing material only. */
export async function GET() {
  const file = await readBrochure();
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(file.data), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${file.name.replace(/[^\w. -]/g, "_")}"`, "X-Content-Type-Options": "nosniff" } });
}

/** Staff upload a new brochure (a PDF, 30 MB at most). */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File) || file.size > 30_000_000) return NextResponse.json({ error: "BAD_REQUEST", message: "Choose a PDF of 30 MB or less." }, { status: 400 });
  const data = Buffer.from(await file.arrayBuffer());
  if (data.subarray(0, 5).toString() !== "%PDF-") return NextResponse.json({ error: "BAD_REQUEST", message: "That file is not a PDF." }, { status: 400 });
  await saveBrochure(file.name.slice(0, 80), data);
  return NextResponse.json({ ok: true });
}
