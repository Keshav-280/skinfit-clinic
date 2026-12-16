import { NextRequest, NextResponse } from "next/server";
import { getSessionUserIdFromRequest } from "@/src/lib/auth/get-session";
import { firstLookPhoto } from "@/src/lib/scanReview/firstLook";

export const runtime = "nodejs";

/** The front photo of the signed-in patient's own scan that is still waiting for the clinic's review. */
export async function GET(request: NextRequest) {
  const userId = await getSessionUserIdFromRequest(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const preview = request.nextUrl.searchParams.get("preview") === "1";
  const photo = await firstLookPhoto(userId, preview);
  return photo ?? NextResponse.json({ error: "Not found" }, { status: 404 });
}
