import { NextResponse } from "next/server";
import { getDoctorPortalStaff } from "@/src/lib/auth/doctor-access";
import { CRM_SHELL_HTML } from "@/src/lib/crm/crmShell.generated";

export const dynamic = "force-dynamic";

/** The clinic CRM screen. Staff only; the data itself comes from /api/crm/* (also staff only). */
export async function GET(request: Request) {
  const staff = await getDoctorPortalStaff();
  if (!staff) {
    const login = new URL("/clinic/login", request.url);
    login.searchParams.set("next", "/clinic/crm");
    return NextResponse.redirect(login);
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
