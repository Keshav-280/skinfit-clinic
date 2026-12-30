import { NextResponse } from "next/server";
import { readPicture } from "@/src/lib/wa/store";

export const dynamic = "force-dynamic";

/**
 * The picture on an offer message. Public, because WhatsApp fetches it when the offer is sent; it only ever
 * serves pictures staff chose for offers, which are meant to be sent to the public.
 */
export async function GET(request: Request) {
  const name = new URL(request.url).searchParams.get("name") ?? "";
  if (!/^kaiceo_[a-z0-9]{1,20}$/.test(name)) return new NextResponse("Not found", { status: 404 });
  const file = await readPicture(name);
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(file.data), {
    headers: { "Content-Type": file.type === "image/png" ? "image/png" : "image/jpeg", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" },
  });
}
