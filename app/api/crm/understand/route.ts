import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { allowRequest, MAX_QUESTION_CHARS } from "@/src/lib/crm/rules";
import { openAiConfigured, understandQuestion } from "@/src/lib/crm/understand";

export const dynamic = "force-dynamic";
const recent = new Map<string, number[]>();

/**
 * Works out what a typed or spoken question means (Hindi, Hinglish, English). It never answers:
 * the screen works out the numbers from the clinic data. Staff only. The records are not sent to OpenAI,
 * only the question text.
 */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  if (!openAiConfigured()) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503 });
  if (!allowRequest(recent, g.userId, Date.now(), 40)) return NextResponse.json({ error: "TOO_MANY" }, { status: 429 });
  const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > MAX_QUESTION_CHARS) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  try {
    const result = await understandQuestion(text);
    if (!result) return NextResponse.json({ error: "NO_ANSWER" }, { status: 502 });
    return NextResponse.json({ result }, { headers: noStore });
  } catch (e) {
    console.error("[crm understand]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 502 });
  }
}
