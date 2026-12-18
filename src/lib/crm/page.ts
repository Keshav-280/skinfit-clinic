import "server-only";
import { NextResponse } from "next/server";
import { getDoctorPortalStaff } from "@/src/lib/auth/doctor-access";
import { CRM_SHELL_HTML } from "@/src/lib/crm/crmShell.generated";

/** The clinic CRM screen. Staff only; the data itself comes from /api/crm/* (also staff only). */
export async function crmPage(request: Request, returnPath: string) {
  const staff = await getDoctorPortalStaff();
  if (!staff) {
    const login = new URL("/clinic/login", request.url);
    login.searchParams.set("next", returnPath);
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
