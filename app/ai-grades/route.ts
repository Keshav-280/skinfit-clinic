import { NextResponse } from "next/server";
import { AI_GRADES_HTML } from "@/src/lib/aiGrade/page";
import { getDoctorPortalStaff } from "@/src/lib/auth/doctor-access";

export const dynamic = "force-dynamic";

/** my.skinfitwellness.in/ai-grades: the trial of A to D grading by AI. Staff only. */
export async function GET() {
  if (!(await getDoctorPortalStaff())) {
    return new NextResponse(null, { status: 307, headers: { Location: "/clinic/login?next=%2Fai-grades" } });
  }
  return new NextResponse(AI_GRADES_HTML, {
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
