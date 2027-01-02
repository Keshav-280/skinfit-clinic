import { redirect } from "next/navigation";
import { after } from "next/server";
import { desc, eq } from "drizzle-orm";
import { format } from "date-fns";
import { db } from "@/src/db";
import { scans, users } from "@/src/db/schema";
import { firstGrades } from "@/src/lib/aiGrade/store";
import { getSessionUserId } from "@/src/lib/auth/get-session";
import { skinTypeCode } from "@/src/lib/report/priorities";
import { gradeGlance } from "@/src/lib/report/glanceLibrary";
import { formatScanDateShort } from "@/src/lib/report/updateReportTemplates";
import {
  firstLookIsBuilding,
  loadPendingReview,
  previousFrontPhoto,
  scheduleFirstLook,
} from "@/src/lib/scanReview/firstLook";
import { firstLookGlance, routineFallbackGlance } from "@/src/lib/scanReview/firstLookRules";
import { latestAppScanJob, posePhotos } from "@/src/lib/scanReview/review";
import { REVIEW_HOURS } from "@/src/lib/staffReview/model";
import { FirstLookLockedSections } from "@/components/report/FirstLookLockedSections";
import { ReportAutoRefresh } from "@/components/report/ReportAutoRefresh";
import { FirstLookView } from "@/components/report/FirstLookView";

export const dynamic = "force-dynamic";

const PHOTO = "/api/patient/first-look/photo?preview=1";

/** What a patient sees while their scan waits for the clinic's review: skin type, grades and At a glance. */
export default async function FirstLookPage() {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const review = await loadPendingReview(userId);
  if (!review && (await latestAppScanJob(userId)) === "working") {
    return (
      <div className="mx-auto w-full max-w-md space-y-4 pb-10">
        <h1 className="font-headline text-2xl font-bold tracking-tight text-[#1E1B31]">Your first look</h1>
        <p className="text-sm leading-relaxed text-[#6B7280]">
          Your photos are saved. Your first look will be ready in a few minutes, and your full report within{" "}
          {REVIEW_HOURS} hours.
        </p>
        <ReportAutoRefresh enabled maxTries={60} message="kAI is looking at your photos. This page updates by itself." />
        <FirstLookLockedSections />
      </div>
    );
  }
  if (!review) {
    // Released (or nothing waiting): go to the real report.
    const [latest] = await db
      .select({ id: scans.id })
      .from(scans)
      .where(eq(scans.userId, userId))
      .orderBy(desc(scans.createdAt), desc(scans.id))
      .limit(1);
    redirect(latest ? `/dashboard/scans/${latest.id}/report` : "/dashboard");
  }

  const written = firstLookGlance(review.firstLook);
  if (!written) void scheduleFirstLook(userId, review);
  const building = !written && firstLookIsBuilding(review.id);

  const hasFront = review.pending ? posePhotos(review.pending).front != null : false;

  const previous = hasFront ? await previousFrontPhoto(userId, review.capturedAt) : null;

  const { marks, work } = await firstGrades(review.id, userId).catch((e) => {
    console.error("[first grades]", e);
    return { marks: null, work: undefined };
  });
  if (work) after(() => work().catch((e) => console.error("[first grades]", e)));
  const [profile] = await db
    .select({ name: users.name, age: users.age, concerns: users.concerns, primaryConcern: users.primaryConcern })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  // Written from the same grades as shown beside it. Without grades, the earlier text or the basic routine.
  const fromGrades = marks && profile ? gradeGlance(marks, { ...profile, concerns: profile.concerns ?? [] }) : null;
  const glance = fromGrades ?? (work && hasFront ? null : written ?? (building ? null : routineFallbackGlance()));
  // acne marks graded C or D count as a low mark score in the clinic's skin type rule
  const skinType = marks?.scars ? skinTypeCode(marks.scars === "C" || marks.scars === "D" ? 0 : 100, profile?.age) : null;

  return (
    <FirstLookView
      scanDate={format(review.capturedAt, "d MMM yyyy")}
      photoUrl={hasFront ? PHOTO : null}
      previous={previous ? { url: previous.url, date: formatScanDateShort(previous.date) } : null}
      skinType={skinType}
      grades={marks}
      glance={glance}
      building={Boolean(work) || (!fromGrades && building)}
    />
  );
}
