import { sendEmailNotification } from "@/src/lib/emailNotification";

/**
 * Short alert emails to the SkinFit team when something happens in the app.
 * Recipients come from the server setting ADMIN_ALERT_EMAILS (comma separated), or the founder if
 * it is not set. Alerts never carry health answers, scores or photos, only who and when.
 * Best effort: a failure here must never affect the patient.
 */

/** Used when the server has no ADMIN_ALERT_EMAILS setting. */
export const DEFAULT_ALERT_EMAIL = "keshavfreeid1@gmail.com";

export type AdminAlertKind = "signup" | "login" | "intake";

const LOGIN_QUIET_MS = 60 * 60 * 1000;
const lastLoginAlert = new Map<string, number>();

export function adminAlertRecipients(raw = process.env.ADMIN_ALERT_EMAILS): string[] {
  return (raw ?? "")
    .split(/[,;\s]+/)
    .map((e) => e.trim())
    .filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
}

/** Who gets team emails: the server setting, or the founder's address if it is not set. */
export function alertRecipients(): string[] {
  const fromEnv = adminAlertRecipients();
  return fromEnv.length > 0 ? fromEnv : [DEFAULT_ALERT_EMAIL];
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One login email per person per hour, so a busy patient does not fill the inbox. */
export function loginAlertDue(userId: string, now = Date.now()): boolean {
  const last = lastLoginAlert.get(userId);
  if (last !== undefined && now - last < LOGIN_QUIET_MS) return false;
  lastLoginAlert.set(userId, now);
  return true;
}

export async function sendAdminAlert(input: {
  kind: AdminAlertKind;
  name: string | null;
  contact: string | null;
  method?: string;
}): Promise<void> {
  try {
    const to = alertRecipients();
    const who = input.name?.trim() || "A patient";
    const title =
      input.kind === "signup"
        ? `New sign-up: ${who}`
        : input.kind === "intake"
          ? `Patient form filled: ${who}`
          : `Patient logged in: ${who}`;
    const when = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    const lines = [
      `${who}${input.contact ? ` (${input.contact})` : ""}`,
      input.method ? `How: ${input.method}` : "",
      `When: ${when} IST`,
    ].filter(Boolean);
    const html = lines.map((l) => `<p>${esc(l)}</p>`).join("");
    for (const address of to) {
      await sendEmailNotification({ to: address, subject: title, html, text: lines.join("\n") });
    }
  } catch (e) {
    console.warn("[adminAlerts] failed", e instanceof Error ? e.message : e);
  }
}
