import { NextResponse } from "next/server";
import { getDoctorPortalStaff } from "@/src/lib/auth/doctor-access";
import { WA_LAB_HTML } from "@/src/lib/wa/labShell.generated";

export const dynamic = "force-dynamic";

/** my.skinfitwellness.in/whatsapp-test: trying the WhatsApp bot apart from the CRM. Staff only. */
export async function GET() {
  if (!(await getDoctorPortalStaff())) {
    // a relative address: behind the proxy the request's own host is not the public one
    return new NextResponse(null, { status: 307, headers: { Location: "/clinic/login?next=%2Fwhatsapp-test" } });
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
