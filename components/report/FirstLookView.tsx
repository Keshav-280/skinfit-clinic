import Link from "next/link";
import type { Marks } from "@/src/lib/grading/rules";
import type { SkinTypeCode } from "@/src/lib/report/priorities";
import type { ReportGlance } from "@/src/lib/report/reportGlance";
import { REVIEW_HOURS } from "@/src/lib/staffReview/model";
import { FirstGradesCard } from "./FirstGradesCard";
import { FirstLookLockedSections } from "./FirstLookLockedSections";
import { ReportAutoRefresh } from "./ReportAutoRefresh";
import { ReportSummaryCard } from "./ReportSummaryCard";
import { SkinTypeCard } from "./SkinProfileCards";
import { ThenNowCompare } from "./ThenNowCompare";

type Props = {
  scanDate: string;
  photoUrl: string | null;
  /** The last scan's photo, when there is one to compare with. */
  previous: { url: string; date: string } | null;
  skinType: SkinTypeCode | null;
  grades: Marks | null;
  glance: ReportGlance | null;
  /** Something is still being worked out, so the page reloads itself. */
  building: boolean;
};

/** What a patient sees right after a scan: skin type, grades and At a glance. The rest is locked. */
export function FirstLookView({ scanDate, photoUrl, previous, skinType, grades, glance, building }: Props) {
  return (
    <div className="mx-auto w-full max-w-md space-y-4 pb-10 lg:grid lg:max-w-5xl lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
      <div className="space-y-4">
        <header>
          <h1 className="font-headline text-2xl font-bold tracking-tight text-[#1E1B31]">Your first look</h1>
          <p className="mt-1 text-sm leading-relaxed text-[#6B7280]">
            Your scan from {scanDate} is with the dermatologist at the clinic. Your full report will be ready within{" "}
            {REVIEW_HOURS} hours, and we will message you in the app when it is.
          </p>
        </header>
        {photoUrl && previous ? (
          <ThenNowCompare previousImage={previous} currentImage={{ url: photoUrl, date: scanDate }} caption="Slide to compare today with your last scan." />
        ) : photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl} alt={`Your scan from ${scanDate}`} className="aspect-[4/5] w-full rounded-[18px] object-cover" />
        ) : null}
      </div>

      <div className="space-y-4">
        {skinType ? <SkinTypeCard skinType={skinType} /> : null}
        <FirstGradesCard grades={grades} />
        {glance ? (
          <ReportSummaryCard glance={glance} />
        ) : (
          <section className="rounded-[24px] bg-white/80 px-3.5 py-4 shadow-[0_16px_44px_-22px_rgba(30,27,49,0.42)]">
            <p className="text-[13px] font-semibold text-[#1E1B31]">At a glance</p>
            <p className="mt-1 text-[13px] leading-snug text-[#6B7280]">kAI is writing your summary. This page updates by itself.</p>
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
    </div>
  );
}
