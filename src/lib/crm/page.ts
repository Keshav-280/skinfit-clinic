import "server-only";
import { NextResponse } from "next/server";
import { getDoctorPortalStaff } from "@/src/lib/auth/doctor-access";
import { CRM_SHELL_HTML } from "@/src/lib/crm/crmShell.generated";

/** The clinic CRM screen. Staff only; the data itself comes from /api/crm/* (also staff only). */
export async function crmPage(returnPath: string) {
  const staff = await getDoctorPortalStaff();
  if (!staff) {
    // A relative address: behind the proxy, request.url holds the container's own host (0.0.0.0:3000).
    return new NextResponse(null, {
      status: 307,
      headers: { Location: `/clinic/login?next=${encodeURIComponent(returnPath)}` },
    });
  }
  return new NextResponse(CRM_SHELL_HTML, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
    },
  });
}
