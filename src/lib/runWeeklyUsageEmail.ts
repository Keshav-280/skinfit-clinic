import { sql } from "drizzle-orm";
import { db } from "@/src/db";
import { alertRecipients } from "@/src/lib/adminAlerts";
import { utcInstantToClinicWallYmdHm } from "@/src/lib/clinicSlotUtcInstant";
import { sendEmailNotification } from "@/src/lib/emailNotification";
import { loadUsageReport } from "@/src/lib/usage/load";
import { PERIODS } from "@/src/lib/usage/summary";
import { weekKey, weeklyUsageDue } from "@/src/lib/weeklyUsageTiming";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Emails the usage report once a week. Called by the existing 2-minute schedule; safe to repeat. */
export async function runWeeklyUsageEmail(): Promise<{ sent: boolean; reason?: string }> {
  const { ymd, hm } = utcInstantToClinicWallYmdHm(new Date());
  if (!weeklyUsageDue(ymd, hm)) return { sent: false, reason: "not due" };

  await db.execute(sql`CREATE TABLE IF NOT EXISTS weekly_usage_emails_sent (
    week_key varchar(10) PRIMARY KEY,
    sent_at timestamptz NOT NULL DEFAULT now()
  )`);
  // Claim the week first, so overlapping runs cannot both send.
  const key = weekKey(ymd);
  const claimed = await db.execute(
    sql`INSERT INTO weekly_usage_emails_sent (week_key) VALUES (${key}) ON CONFLICT DO NOTHING RETURNING week_key`
  );
  if (claimed.rows.length === 0) return { sent: false, reason: "already sent" };

  try {
    const report = await loadUsageReport();
    const head = ["What", ...PERIODS].map((h) => `<th style="text-align:${h === "What" ? "left" : "right"};padding:6px 10px;border-bottom:1px solid #ddd">${esc(h)}</th>`).join("");
    const body = report.rows
      .map(
        (r) =>
          `<tr><td style="padding:6px 10px">${esc(r.label)}</td>${r.values
            .map((v) => `<td style="text-align:right;padding:6px 10px">${v}</td>`)
            .join("")}</tr>`
      )
      .join("");
    const html =
      `<p>SkinFit weekly usage. ${report.totalPatients} patient accounts; ${report.excluded} testing accounts are left out.</p>` +
      `<p>Scans waiting for review now: <b>${report.waiting}</b>${report.overdue ? `, ${report.overdue} past the promised time` : ""}.</p>` +
      `<table style="border-collapse:collapse;font-family:sans-serif;font-size:14px"><tr>${head}</tr>${body}</table>`;
    const text = report.rows.map((r) => `${r.label}: ${r.values.join(" | ")}`).join("\n");
    let ok = false;
    for (const to of alertRecipients()) {
      const res = await sendEmailNotification({ to, subject: `SkinFit weekly usage, week of ${key}`, html, text });
      ok = ok || res.ok;
    }
    if (!ok) throw new Error("no email was sent");
    return { sent: true };
  } catch (e) {
    // Let the next run try again.
    await db.execute(sql`DELETE FROM weekly_usage_emails_sent WHERE week_key = ${key}`).catch(() => undefined);
    console.error("weekly usage email failed", e instanceof Error ? e.message : e);
    return { sent: false, reason: "failed" };
  }
}
