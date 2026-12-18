import { NextResponse } from "next/server";
import { getDoctorPortalStaff } from "@/src/lib/auth/doctor-access";
import { WA_LAB_HTML } from "@/src/lib/wa/labShell.generated";

export const dynamic = "force-dynamic";

/** my.skinfitwellness.in/whatsapp-test: trying the WhatsApp bot apart from the CRM. Staff only. */
export async function GET(request: Request) {
  if (!(await getDoctorPortalStaff())) {
    const login = new URL("/clinic/login", request.url);
    login.searchParams.set("next", "/whatsapp-test");
    return NextResponse.redirect(login);
  }
  return new NextResponse(WA_LAB_HTML, {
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
