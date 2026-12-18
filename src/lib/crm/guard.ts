import "server-only";
import { NextResponse } from "next/server";
import { getDoctorPortalStaff } from "@/src/lib/auth/doctor-access";
import { isSameSite } from "@/src/lib/crm/rules";

/** Staff only (doctor or admin login). POST requests must also come from the same site. */
export async function crmGuard(
  request: Request,
  opts: { write?: boolean } = {}
): Promise<{ userId: string } | NextResponse> {
  if (opts.write && !isSameSite(request.headers.get("origin"), request.headers.get("host"))) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const staff = await getDoctorPortalStaff();
  if (!staff) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  return { userId: staff.id };
}

export const noStore = { "Cache-Control": "no-store" } as const;
