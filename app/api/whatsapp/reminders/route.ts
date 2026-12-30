import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { getReminderSettings, recentReminders, saveReminderSettings } from "@/src/lib/crm/reminders";

export const dynamic = "force-dynamic";

/** The reminder switches and what was sent lately. Staff only. */
export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  return NextResponse.json({ settings: await getReminderSettings(), recent: await recentReminders() }, { headers: noStore });
}

export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  return NextResponse.json({ settings: await saveReminderSettings(body) });
}
