import { NextResponse } from "next/server";
import { crmGuard, staffName } from "@/src/lib/crm/guard";
import { insideReplyWindow } from "@/src/lib/wa/core";
import { fileKind } from "@/src/lib/wa/fileRules";
import { sendFile } from "@/src/lib/wa/send";
import { getChat, recordMessage } from "@/src/lib/wa/store";

export const dynamic = "force-dynamic";

const bad = (message: string, status = 400) => NextResponse.json({ error: "BAD_REQUEST", message }, { status });

/** Staff send a photo or file in a chat. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  if (Number(request.headers.get("content-length") ?? 0) > 17_000_000) return bad("The file is too large.", 413);
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const phone = String(form?.get("phone") ?? "").replace(/\D/g, "");
  const caption = String(form?.get("caption") ?? "").trim().slice(0, 900);
  if (!(file instanceof File)) return bad("No file.");
  const chat = phone ? await getChat(phone) : null;
  if (!chat) return bad("No chat.");
  if (!insideReplyWindow(chat.lastInAt)) return bad("More than 24 hours since their last message. WhatsApp only allows an approved message now.");
  const checked = fileKind(file.type, file.size);
  if ("error" in checked) return bad(checked.error);
  const sent = await sendFile(phone, checked.kind, file, file.name.slice(0, 120), caption);
  if (!sent.ok) return bad(sent.detail, 502);
  await recordMessage({ phone, waId: sent.messageId, dir: "out", sender: "staff", text: caption || file.name.slice(0, 120), mediaId: sent.mediaId, mediaType: file.type, by: await staffName(g.userId) });
  return NextResponse.json({ ok: true });
}
