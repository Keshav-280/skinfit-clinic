import { NextResponse } from "next/server";
import { getDoctorPortalStaff } from "@/src/lib/auth/doctor-access";
import { GRADING_HTML } from "@/src/lib/grading/page";

export const dynamic = "force-dynamic";

/** my.skinfitwellness.in/grading: give photos a grade from A to D, on a phone or a computer. Staff only. */
export async function GET() {
  if (!(await getDoctorPortalStaff())) {
    return new NextResponse(null, { status: 307, headers: { Location: "/clinic/login?next=%2Fgrading" } });
  }
  return new NextResponse(GRADING_HTML, {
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
