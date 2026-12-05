/** What the chat assistant is told about a scan that is waiting for the clinic team. */
import { REVIEW_HOURS } from "@/src/lib/staffReview/model";

export type ChatReviewState =
  | { state: "none" }
  | { state: "pending" }
  | { state: "retake"; reason: string };

export function chatReviewStatusLine(review: ChatReviewState): string {
  if (review.state === "pending") {
    return `SCAN WAITING FOR REVIEW: the patient's newest scan has been received and the SkinFit clinic team is reviewing it. Its scores and report are not available yet; this usually takes up to ${REVIEW_HOURS} hours. If they ask about that scan, its scores or their report, say this plainly, never guess or estimate any result, and do not ask them to scan again. Any scan listed here is an earlier one, so say so if you mention it. If they say it has been longer than ${REVIEW_HOURS} hours, point them to Clinic Support (the headset icon in this chat).`;
  }
  if (review.state === "retake") {
    const reason = review.reason.replace(/\s+/g, " ").trim().slice(0, 300);
    return `RETAKE NEEDED: the clinic team could not use the patient's last scan and asked for a new one.${reason ? ` Their reason: "${reason}".` : ""} If they ask about their report, tell them this in plain words and ask them to take the scan again. Any scan listed here is an earlier one.`;
  }
  return "";
}
