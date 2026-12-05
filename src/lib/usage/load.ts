import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/src/db";
import {
  chatMessages,
  chatThreads,
  clinicExternalReports,
  scans,
  users,
  wellnessCheckins,
} from "@/src/db/schema";
import { ensureClinicDeviceReportColumns } from "@/src/lib/clinicExternalReports";
import { ensureIntakeSchema } from "@/src/lib/intake/store";
import { ensureScanReviewSchema } from "@/src/lib/scanReview/hold";
import { REVIEW_HOURS } from "@/src/lib/staffReview/model";
import { countByPeriod, testAccountIds, type UsageEvent } from "@/src/lib/usage/summary";

export type UsageRow = { label: string; note?: string; values: number[] };

export async function loadUsageReport(now = new Date()) {
  await Promise.all([ensureScanReviewSchema(db), ensureIntakeSchema(), ensureClinicDeviceReportColumns()]);

  const patients = await db
    .select({ id: users.id, email: users.email, phone: users.phone, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.role, "patient"));
  const tests = testAccountIds(patients);
  const counted = new Set(patients.map((p) => p.id).filter((id) => !tests.has(id)));

  const [scanRows, reviewRes, checkins, questions, medixora, formRes] = await Promise.all([
    db.select({ id: scans.id, userId: scans.userId, at: scans.createdAt }).from(scans),
    db.execute(sql`SELECT user_id, status, scan_id, captured_at, reviewed_at FROM scan_reviews`),
    db
      .select({ userId: wellnessCheckins.userId, at: wellnessCheckins.submittedAt })
      .from(wellnessCheckins)
      .where(isNotNull(wellnessCheckins.submittedAt)),
    db
      .select({ userId: chatThreads.userId, at: chatMessages.createdAt })
      .from(chatMessages)
      .innerJoin(chatThreads, eq(chatMessages.threadId, chatThreads.id))
      .where(and(eq(chatThreads.assistantId, "ai"), eq(chatMessages.sender, "patient"))),
    db
      .select({ userId: clinicExternalReports.patientUserId, at: clinicExternalReports.createdAt })
      .from(clinicExternalReports)
      .where(
        and(
          eq(clinicExternalReports.reportKind, "medixora"),
          isNotNull(clinicExternalReports.storagePath),
          isNotNull(clinicExternalReports.patientUserId)
        )
      ),
    db.execute(sql`SELECT user_id, created_at FROM clinic_intake_forms`),
  ]);

  const event = (userId: unknown, at: unknown): UsageEvent => ({
    userId: String(userId),
    at: new Date(at as string),
  });
  const reviews = reviewRes.rows;
  // A reviewed scan is already counted when the patient took it, so skip its published copy.
  const fromReview = new Set(reviews.filter((r) => r.scan_id != null).map((r) => Number(r.scan_id)));
  const taken = [
    ...scanRows.filter((s) => !fromReview.has(s.id)).map((s) => event(s.userId, s.at)),
    ...reviews.map((r) => event(r.user_id, r.captured_at)),
  ];
  const sent = reviews
    .filter((r) => r.status === "approved" && r.reviewed_at)
    .map((r) => event(r.user_id, r.reviewed_at));
  const answered = checkins.map((c) => event(c.userId, c.at));
  const asked = questions.map((q) => event(q.userId, q.at));

  const count = (events: UsageEvent[], people = false) => countByPeriod(events, counted, now, people);
  const rows: UsageRow[] = [
    { label: "New patient accounts", values: count(patients.map((p) => event(p.id, p.createdAt))) },
    {
      label: "Patients who used the app",
      note: "Took a scan, filled a check-in or asked kAI",
      values: count([...taken, ...answered, ...asked], true),
    },
    { label: "Scans taken", values: count(taken) },
    { label: "Reports sent after staff review", values: count(sent) },
    { label: "Weekly check-ins filled", values: count(answered) },
    { label: "Messages to kAI", values: count(asked) },
    { label: "Medixora reports added", values: count(medixora.map((m) => event(m.userId, m.at))) },
    { label: "Clinic forms filled", values: count(formRes.rows.map((f) => event(f.user_id, f.created_at))) },
  ];

  const waiting = reviews.filter(
    (r) => (r.status === "pending" || r.status === "publishing") && counted.has(String(r.user_id))
  );
  return {
    rows,
    totalPatients: counted.size,
    excluded: tests.size,
    waiting: waiting.length,
    overdue: waiting.filter(
      (r) => now.getTime() - new Date(r.captured_at as string).getTime() > REVIEW_HOURS * 3600_000
    ).length,
  };
}
