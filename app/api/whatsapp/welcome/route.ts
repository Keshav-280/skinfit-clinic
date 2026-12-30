import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { checkFill } from "@/src/lib/crm/templateRules";
import { approvedOptions } from "@/src/lib/wa/options";
import { saveSetting } from "@/src/lib/wa/store";
import { getWelcome } from "@/src/lib/wa/welcome";
import { welcomeSettings } from "@/src/lib/wa/welcomeRules";

export const dynamic = "force-dynamic";

/** The welcome message for new leads. Staff only. */
export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  return NextResponse.json({ welcome: await getWelcome() }, { headers: noStore });
}

export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
  let next = welcomeSettings(body);
  if (body.on === true) {
    // switching on needs a complete, approved message
    const option = (await approvedOptions().catch(() => [])).find((o) => o.template === next.template && o.language === next.language);
    const fill = option ? checkFill(option, next.values, next.image) : { error: "Choose an approved message first." };
    if ("error" in fill) return NextResponse.json({ error: "BAD_REQUEST", message: fill.error }, { status: 400 });
    next = { ...next, values: fill.values, image: fill.image ?? "" };
  }
  await saveSetting("welcome", JSON.stringify(next));
  return NextResponse.json({ welcome: next });
}
