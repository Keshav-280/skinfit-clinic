import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { addDevice, pushPublicKey } from "@/src/lib/wa/push";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  return NextResponse.json({ key: await pushPublicKey() }, { headers: noStore });
}

/** This device wants alerts. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  const body = (await request.json().catch(() => null)) as { subscription?: Parameters<typeof addDevice>[0] } | null;
  const ok = body?.subscription ? await addDevice(body.subscription, g.userId) : false;
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "BAD_REQUEST", message: "This browser's alerts cannot be used." }, { status: 400 });
}
