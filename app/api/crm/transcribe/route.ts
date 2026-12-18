import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { allowRequest, MAX_AUDIO_BYTES } from "@/src/lib/crm/rules";
import { openAiConfigured, transcribeAudio } from "@/src/lib/crm/understand";

export const dynamic = "force-dynamic";
const recent = new Map<string, number[]>();

/** Turns a short voice recording into text (Hindi, Hinglish, English). Staff only. The audio is not stored. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  if (!openAiConfigured()) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503 });
  if (!allowRequest(recent, g.userId, Date.now(), 25)) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 }); }
  const file = form.get("audio");
  if (!(file instanceof File) || file.size === 0 || file.size > MAX_AUDIO_BYTES || !/^audio\//.test(file.type || "audio/webm")) {
    return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  }
  let hints: string[] = [];
  try {
    const parsed = JSON.parse(String(form.get("hint") ?? "[]"));
    if (Array.isArray(parsed)) hints = parsed.filter((h): h is string => typeof h === "string").map((h) => h.slice(0, 40)).slice(0, 40);
  } catch { /* no hints */ }
  try {
    const text = await transcribeAudio(Buffer.from(await file.arrayBuffer()), file.type, hints);
    return text ? NextResponse.json({ text }, { headers: noStore }) : NextResponse.json({ error: "NO_SPEECH" }, { status: 422 });
  } catch (e) {
    console.error("[crm transcribe]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 502 });
  }
}
