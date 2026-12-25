import { after, NextResponse } from "next/server";
import { parseWebhook, webhookAllowed } from "@/src/lib/wa/core";
import { handleWebhook } from "@/src/lib/wa/handle";

export const dynamic = "force-dynamic";

/** Meta's one-time check that this address is ours. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const token = process.env.WA_VERIFY_TOKEN?.trim();
  if (q.get("hub.mode") === "subscribe" && token && q.get("hub.verify_token") === token) {
    return new NextResponse(q.get("hub.challenge") ?? "", { status: 200 });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

/** Incoming WhatsApp messages. Answers at once; the work (saving, bot reply) happens afterwards. */
export async function POST(request: Request) {
  const raw = await request.text();
  // the old-chat sync sent when a WhatsApp Business app number is connected comes in large pieces
  if (raw.length > 8_000_000) return new NextResponse("Too large", { status: 413 });
  const ok = webhookAllowed({
    raw,
    signature: request.headers.get("x-hub-signature-256"),
    key: new URL(request.url).searchParams.get("key"),
    appSecret: process.env.WA_APP_SECRET,
    verifyToken: process.env.WA_VERIFY_TOKEN,
  });
  if (!ok) return new NextResponse("Forbidden", { status: 403 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse("Bad request", { status: 400 });
  }
  after(() => handleWebhook(parseWebhook(body)).catch((e) => console.error("[wa webhook]", e)));
  return NextResponse.json({ ok: true });
}
