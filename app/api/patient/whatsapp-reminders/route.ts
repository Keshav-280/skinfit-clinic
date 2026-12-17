import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/src/db";
import { users } from "@/src/db/schema";
import { getSessionUserIdFromRequest } from "@/src/lib/auth/get-session";
import { toWhatsAppNumber } from "@/src/lib/whatsapp/cloudApi";
import { getWhatsappChoice, setWhatsappChoice } from "@/src/lib/whatsapp/prefs";

export const dynamic = "force-dynamic";

async function currentPatient(req: Request) {
  const userId = await getSessionUserIdFromRequest(req);
  if (!userId) return null;
  const [user] = await db
    .select({ id: users.id, role: users.role, phone: users.phone, countryCode: users.phoneCountryCode })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return user ?? null;
}

/** choice: true = yes, false = no, null = not asked yet. available: a patient with a real mobile number. */
export async function GET(req: Request) {
  try {
    const user = await currentPatient(req);
    if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    const available = user.role === "patient" && toWhatsAppNumber(user.countryCode, user.phone) !== null;
    return NextResponse.json({ available, choice: available ? await getWhatsappChoice(user.id) : null });
  } catch (e) {
    console.error("whatsapp reminders GET", e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await currentPatient(req);
    if (!user) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    const body = (await req.json().catch(() => null)) as { optedIn?: unknown } | null;
    if (typeof body?.optedIn !== "boolean") return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
    if (user.role !== "patient" || toWhatsAppNumber(user.countryCode, user.phone) === null) {
      return NextResponse.json({ error: "NOT_AVAILABLE" }, { status: 400 });
    }
    await setWhatsappChoice(user.id, body.optedIn);
    return NextResponse.json({ ok: true, choice: body.optedIn });
  } catch (e) {
    console.error("whatsapp reminders POST", e);
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
}
