import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { cleanMarks, graderName, referenceKey } from "@/src/lib/grading/rules";
import { addChart, addPatientScans, addPhoto, saveMarks, state } from "@/src/lib/grading/store";

export const dynamic = "force-dynamic";

const bad = (message: string) => NextResponse.json({ error: "BAD_REQUEST", message }, { status: 400 });

export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  const grader = graderName(new URL(request.url).searchParams.get("grader"));
  if (!grader) return bad("Type your name.");
  return NextResponse.json(await state(grader), { headers: noStore });
}

/** One upload, one "add patient scans", or one set of grades. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;

  if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    const file = (await request.formData().catch(() => null))?.get("file");
    if (!(file instanceof File) || file.size > 15_000_000) return bad("Choose a photo of 15 MB or less.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const chart = referenceKey(file.name);
    try {
      if (chart) {
        await addChart(chart, bytes);
        return NextResponse.json({ chart: true });
      }
      return NextResponse.json({ added: await addPhoto("upload", file.name, bytes) });
    } catch (e) {
      console.error("[grading upload]", e instanceof Error ? e.message : e);
      return bad("That file could not be read as a photo.");
    }
  }

  const body = (await request.json().catch(() => null)) as { action?: string; grader?: string; id?: string; marks?: unknown } | null;
  if (body?.action === "patients") return NextResponse.json(await addPatientScans());
  const grader = graderName(body?.grader);
  if (!grader || !body?.id) return bad("Nothing to save.");
  if (!(await saveMarks(grader, String(body.id), cleanMarks(body.marks)))) return bad("That photo is no longer there.");
  return NextResponse.json({ ok: true });
}
