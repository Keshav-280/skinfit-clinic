import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { getReminderSettings, recentReminders, saveReminderSettings } from "@/src/lib/crm/reminders";
import { toChoice, type Choice } from "@/src/lib/crm/templateRules";
import { listTemplates } from "@/src/lib/wa/templates";

export const dynamic = "force-dynamic";

/** The message settings, the approved wordings to pick from, and what was sent lately. Staff only. */
export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  let choices: Choice[] = [];
  let choicesError = "";
  try {
    choices = (await listTemplates()).map(toChoice).filter((c): c is Choice => c !== null);
  } catch (e) {
    console.error("[wa templates]", e instanceof Error ? e.message : e);
    choicesError = "The list of approved messages could not be loaded just now.";
  }
  return NextResponse.json({ settings: await getReminderSettings(), recent: await recentReminders(), choices, choicesError }, { headers: noStore });
}

/** Saves the settings. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  return NextResponse.json({ settings: await saveReminderSettings(body) });
}
