import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { format } from "date-fns";
import { db } from "@/src/db";
import { scans } from "@/src/db/schema";
import { getSessionUserId } from "@/src/lib/auth/get-session";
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
import { ReportSummaryCard } from "@/components/report/ReportSummaryCard";
import { ThenNowCompare } from "@/components/report/ThenNowCompare";

export const dynamic = "force-dynamic";

const PHOTO = "/api/patient/first-look/photo?preview=1";

/** What a patient sees while their scan waits for the clinic's review: no scores, most of it locked. */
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
  // Nothing personal could be written: show the basic routine rather than nothing.
  const glance = written ?? (building ? null : routineFallbackGlance());

  const hasFront = review.pending ? posePhotos(review.pending).front != null : false;
  const previous = hasFront ? await previousFrontPhoto(userId, review.capturedAt) : null;
  const nowDate = formatScanDateShort(review.capturedAt);

  return (
    <div className="mx-auto w-full max-w-md space-y-4 pb-10">
      <header>
        <h1 className="font-headline text-2xl font-bold tracking-tight text-[#1E1B31]">Your first look</h1>
        <p className="mt-1 text-sm leading-relaxed text-[#6B7280]">
          Your scan from {format(review.capturedAt, "d MMM yyyy")} is with the dermatologist at the clinic.
          Your full report will be ready within {REVIEW_HOURS} hours, and we will message you in the app
          when it is.
        </p>
      </header>

      {hasFront && previous ? (
        <ThenNowCompare
          previousImage={{ url: previous.url, date: formatScanDateShort(previous.date) }}
          currentImage={{ url: PHOTO, date: nowDate }}
          caption="Slide to compare today with your last scan."
        />
      ) : hasFront ? (
        <section className="rounded-[24px] bg-white/80 px-3.5 py-4 shadow-[0_16px_44px_-22px_rgba(30,27,49,0.42)]">
          <p className="mb-2 text-[13px] font-semibold text-[#1E1B31]">Your starting photo</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={PHOTO}
            alt={`Your scan from ${nowDate}`}
            className="aspect-[4/5] w-full rounded-[18px] object-cover"
          />
          <p className="mt-2 text-[11.5px] leading-[1.45] text-[#8B93A4]">
            Your next scan will be compared with this one.
          </p>
        </section>
      ) : null}

      {glance ? (
        <ReportSummaryCard glance={glance} />
      ) : (
        <section className="rounded-[24px] bg-white/80 px-3.5 py-4 shadow-[0_16px_44px_-22px_rgba(30,27,49,0.42)]">
          <p className="text-[13px] font-semibold text-[#1E1B31]">At a glance</p>
          <p className="mt-1 text-[13px] leading-snug text-[#6B7280]">
            kAI is writing your summary. This page updates by itself.
          </p>
        </section>
      )}
      <ReportAutoRefresh enabled={building} />

      <FirstLookLockedSections />

      <Link
        href="/dashboard"
        className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#1E1B31] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#242A5F]"
      >
        Go to dashboard
      </Link>
    </div>
  );
}
