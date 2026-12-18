import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { allowRequest, MAX_QUESTION_CHARS } from "@/src/lib/crm/rules";
import { openAiConfigured, readCommand } from "@/src/lib/crm/understand";

export const dynamic = "force-dynamic";
const recent = new Map<string, number[]>();
const clean = (v: unknown, n: number, each: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, each)).filter(Boolean).slice(0, n) : []);

/**
 * Works out what a typed or spoken instruction means ("book Priya tomorrow 4 pm"). It never does anything:
 * the screen asks for any missing detail and saves only after the person confirms. Staff only.
 * Only the sentence, the staff names, procedure names and today's date are sent to OpenAI, never patient records.
 */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  if (!openAiConfigured()) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503 });
  if (!allowRequest(recent, g.userId, Date.now(), 40)) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > MAX_QUESTION_CHARS) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  const today = typeof body?.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : "";
  if (!today) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  const pend = body?.pending && typeof body.pending === "object" ? (body.pending as Record<string, unknown>) : null;
  try {
    const result = await readCommand(text, {
      today,
      weekday: typeof body?.weekday === "string" ? body.weekday.slice(0, 12) : "",
      nowTime: typeof body?.nowTime === "string" && /^\d{2}:\d{2}$/.test(body.nowTime) ? body.nowTime : "",
      staff: clean(body?.staff, 40, 60),
      procedures: clean(body?.procedures, 150, 80),
      pending: pend ? { intent: String(pend.intent ?? "").slice(0, 30), asking: String(pend.asking ?? "").slice(0, 30) } : null,
    });
    if (!result) return NextResponse.json({ error: "NO_ANSWER" }, { status: 502 });
    return NextResponse.json({ result }, { headers: noStore });
  } catch (e) {
    console.error("[crm command]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 502 });
  }
}
