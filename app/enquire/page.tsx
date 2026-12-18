import type { Metadata } from "next";
import { EnquiryForm } from "@/components/enquire/EnquiryForm";

export const metadata: Metadata = {
  title: "Book a consultation",
  description: "Ask SkinFit Wellness about your skin, hair or body concern.",
};

export const dynamic = "force-dynamic";

export default function EnquirePage() {
  // the number the chat button opens: a test number while testing
  return <EnquiryForm chatNumber={process.env.WA_CHAT_NUMBER?.replace(/\D/g, "") || "919187967633"} />;
}
