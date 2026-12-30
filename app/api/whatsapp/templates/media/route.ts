import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { crmGuard } from "@/src/lib/crm/guard";
import { headerMedia } from "@/src/lib/wa/fileRules";
import { savePicture } from "@/src/lib/wa/store";

export const dynamic = "force-dynamic";

const bad = (message: string, status = 400) => NextResponse.json({ error: "BAD_REQUEST", message }, { status });

/** Staff upload the picture or video to put on top of a message they are about to send. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  if (Number(request.headers.get("content-length") ?? 0) > 17_000_000) return bad("The file is too large.", 413);
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File) || !file.size) return bad("No file.");
  if (file.size > 16_000_000) return bad("The file is too large.");
  const data = Buffer.from(await file.arrayBuffer());
  const checked = headerMedia(data);
  if ("error" in checked) return bad(checked.error);
  // a name nobody can guess, because WhatsApp has to fetch it without signing in
  const name = "kaiceo_" + BigInt("0x" + randomBytes(12).toString("hex")).toString(36).slice(0, 18);
  await savePicture(name, checked.type, data);
  return NextResponse.json({ path: `/api/whatsapp/picture?name=${name}${checked.type === "video/mp4" ? "&kind=video" : ""}` });
}
