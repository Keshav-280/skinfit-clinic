import { NextResponse } from "next/server";
import { crmGuard } from "@/src/lib/crm/guard";
import { fetchMedia } from "@/src/lib/wa/send";
import { mediaKnown } from "@/src/lib/wa/store";

export const dynamic = "force-dynamic";

const SHOWN = /^(image\/(jpeg|png|webp)|audio\/|video\/(mp4|3gpp))/;

/** A photo or voice note from a chat. Staff only, and only files that arrived in a chat. */
export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  const id = new URL(request.url).searchParams.get("id")?.replace(/\D/g, "") ?? "";
  if (!id || !(await mediaKnown(id))) return new NextResponse("Not found", { status: 404 });
  const file = await fetchMedia(id);
  if (!file) return new NextResponse("WhatsApp no longer has this file.", { status: 404 });
  return new NextResponse(file.body, {
    headers: {
      "Content-Type": SHOWN.test(file.type) ? file.type : "application/octet-stream",
      "Content-Disposition": SHOWN.test(file.type) ? "inline" : "attachment",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
