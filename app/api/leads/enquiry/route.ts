import { after, NextResponse } from "next/server";
import { parseEnquiry, type Enquiry } from "@/src/lib/wa/enquiry";
import { saveEnquiry } from "@/src/lib/wa/enquiryStore";
import { isSameSite } from "@/src/lib/crm/rules";
import { checkRateLimit } from "@/src/lib/security/rateLimit";
import { sendWelcome } from "@/src/lib/wa/welcome";

export const dynamic = "force-dynamic";

const HOUR = 3600_000;

async function welcome(e: Enquiry) {
  // one message a day to a number, so the form cannot be used to pester someone
  if (!e.whatsappOk || !checkRateLimit("enq-msg:" + e.phone, 1, 24 * HOUR).allowed) return;
  await sendWelcome(e.phone, e.name, e.concern);
}

/** Public: the website enquiry form. */
export async function POST(request: Request) {
  if (!isSameSite(request.headers.get("origin"), request.headers.get("host"))) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (!checkRateLimit("enq-ip:" + ip, 8, HOUR).allowed) return NextResponse.json({ message: "Too many tries. Please try again later." }, { status: 429 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  // a hidden box that people never see; only form-filling programs put something in it
  if (body?.website) return NextResponse.json({ ok: true });
  const parsed = parseEnquiry(body);
  if (!parsed.ok) return NextResponse.json({ message: parsed.error }, { status: 400 });
  try {
    await saveEnquiry(parsed.value);
  } catch (e) {
    console.error("[enquiry]", e);
    return NextResponse.json({ message: "Something went wrong. Please message us on WhatsApp instead." }, { status: 500 });
  }
  after(() => welcome(parsed.value).catch((e) => console.error("[enquiry message]", e)));
  return NextResponse.json({ ok: true });
}
