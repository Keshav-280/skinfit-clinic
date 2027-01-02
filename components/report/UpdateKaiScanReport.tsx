"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { ConcernChipId } from "@/components/dashboard/ConcernChips";
import { dismissUnreadReadyScan } from "@/src/lib/scanJobNotifications";
import type { MovementGroups } from "@/src/lib/report/buildMovementGroups";
import type { KaiReportParamRow } from "@/src/lib/kaiReportMapping";
import { LockedSection } from "./LockedSection";
import { SkinScoresCard, SkinTypeCard } from "./SkinProfileCards";
import type { SkinTypeCode } from "@/src/lib/report/priorities";
import { ReportSummaryCard } from "./ReportSummaryCard";
import type { ReportGlance } from "@/src/lib/report/reportGlance";
import type {
  DetectionRegion,
  ProxyRegion,
  WrinkleLine,
} from "@/src/lib/scanDetectionRegions";
import { ReportShell } from "./ReportShell";
import { ThenNowCompare } from "./ThenNowCompare";
import { ReportAutoRefresh } from "./ReportAutoRefresh";
import { FaceMapSection } from "./FaceMapSection";
import { ClinicReviewNote } from "./ClinicReviewNote";
import type { ZoomMarks } from "@/src/lib/report/markZoom";
import { MovementSection } from "./MovementSection";
import { AttributionSection } from "./AttributionSection";
import { NextStepCTA } from "./NextStepCTA";
import { ReportShareFooter } from "./ReportShareFooter";
import { GoogleReviewPrompt } from "./GoogleReviewPrompt";
import { coverHeadline, shortHeadline } from "./reportCopy";
import type { ReportFocusAction } from "@/src/lib/report/reportFocusActions";
import {
  downloadKaiReportPdf,
  pdfParamsFromRows,
  type KaiReportPdfData,
} from "@/src/lib/report/kaiReportPdf";

export type UpdateKaiScanReportProps = {
  scanId: number;
  /** No staff review yet: markings, scores and comparisons stay closed. */
  locked?: boolean;
  /** Set once the clinic has scored this scan. */
  review?: { note: string } | null;
  grade: string;
  headline: string;
  metaLeft: string;
  metaRight: string;
  movementBadge: {
    label: string;
    type: "improving" | "flat" | "declining";
  };
  subtitle: string;
  position: { current: number; previous: number };
  thenNow: {
    previous: { url: string; date: string };
    /** The patient's first scan, offered as a toggle in the slider. */
    first?: { url: string; date: string };
    current: { url: string; date: string };
    caption?: string;
  };
  scanImages: Array<{ url: string; label: string; poseId?: string }>;
  zoomMarks?: ZoomMarks | null;
  detectionRegions: DetectionRegion[];
  detectionRegionsByPose?: Record<string, DetectionRegion[]>;
  wrinkleLines: WrinkleLine[];
  wrinkleMaskUrl?: string | null;
  spotAnnotatedUrl?: string | null;
  bakedSpotAnnotations?: boolean;
  maskExportVersion?: number | null;
  proxyRegions: ProxyRegion[];
  parameters: KaiReportParamRow[];
  movementGroups: MovementGroups;
  glance?: ReportGlance | null;
  skinType?: SkinTypeCode | null;
  attributionCards: Array<{ label: string; text: string }>;
  weekRecap: Array<{ label: string; value: string }>;
  weekHighlight?: string | null;
  actions: ReportFocusAction[];
  nextStep: { heading: string; body: string };
  doctorName: string;
  aiUnavailable?: boolean;
  shareLine: string;
};

export function UpdateKaiScanReport({
  scanId,
  locked = false,
  review,
  grade,
  headline,
  metaLeft,
  metaRight,
  movementBadge,
  subtitle,
  position,
  thenNow,
  scanImages,
  zoomMarks,
  detectionRegions,
  detectionRegionsByPose,
  wrinkleLines,
  wrinkleMaskUrl,
  spotAnnotatedUrl,
  bakedSpotAnnotations = false,
  maskExportVersion,
  proxyRegions,
  parameters,
  movementGroups,
  glance,
  skinType,
  attributionCards,
  nextStep,
  doctorName,
  aiUnavailable,
  shareLine,
}: UpdateKaiScanReportProps) {
  const reportRef = useRef<HTMLDivElement>(null);
  const [concern, setConcern] = useState<ConcernChipId>("all");

  useEffect(() => {
    dismissUnreadReadyScan(scanId);
  }, [scanId]);

  const chips = parameters
    .filter((p) => p.concernChipId != null)
    .map((p) => ({
      id: p.concernChipId!,
      name: p.shortName,
      grade: p.grade,
      color: p.gradeColor,
    }));

  function selectConcern(id: ConcernChipId) {
    setConcern(id);
  }

  const pdfData: KaiReportPdfData = {
    kind: "update",
    title: shortHeadline(headline),
    headline,
    grade,
    metaLeft,
    metaRight,
    badge: movementBadge,
    subtitle,
    position,
    scanImages: scanImages.map((s) => ({ url: s.url, label: s.label })),
    glance,
    skinType,
    parameters: pdfParamsFromRows(parameters),
    actions: [],
    actionsHeading: "",
    nextStep,
    primary: { label: "Book your visit", href: "/dashboard?book=1" },
    secondary: {
      label: "Contact clinic support",
      href: "/dashboard/chat?assistant=support",
    },
    thenNow,
    movementGroups,
    attribution: attributionCards,
  };

  return (
    <>
    <ReportShell reportRef={reportRef}>
      <FaceMapSection
        scanImages={scanImages}
        zoomMarks={zoomMarks}
        detectionRegions={detectionRegions}
        detectionRegionsByPose={detectionRegionsByPose}
        wrinkleLines={wrinkleLines}
        wrinkleMaskUrl={wrinkleMaskUrl}
        spotAnnotatedUrl={spotAnnotatedUrl}
        bakedSpotAnnotations={bakedSpotAnnotations}
        maskExportVersion={maskExportVersion}
        proxyRegions={proxyRegions}
        parameterGrades={chips}
        activeConcern={concern}
        onConcernChange={selectConcern}
        cover={{
          grade,
          position: position.current,
          title: coverHeadline(headline, grade),
          badge: movementBadge,
          meta: { left: metaLeft, right: metaRight },
        }}
        locked={locked}
        reviewed={Boolean(review)}
        note={locked ? undefined : "Scores are out of 100. 100 is the best and 1 is the lowest."}
        toolbar={
          <Link
            href="/dashboard/history"
            className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-[12px] font-semibold text-white backdrop-blur-sm"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            History
          </Link>
        }
      >
        <ReportAutoRefresh enabled={Boolean(aiUnavailable)} />

        {review?.note ? <ClinicReviewNote note={review.note} /> : null}
        {skinType ? <SkinTypeCard skinType={skinType} /> : null}
        {locked ? <LockedSection title="Your skin scores" /> : <SkinScoresCard parameters={parameters} />}

        {glance ? (
          <div className="report-enter report-enter-d2">
            <ReportSummaryCard glance={locked ? { ...glance, move: null } : glance} />
          </div>
        ) : null}

        {/* only the patient's own photos, so it stays open before verification */}
        <div className="report-enter report-enter-d2">
          <ThenNowCompare
            previousImage={thenNow.previous}
            firstImage={thenNow.first}
            currentImage={thenNow.current}
            caption={thenNow.caption}
          />
        </div>

        {locked ? (
          <LockedSection title="What moved" />
        ) : (
          <div className="report-enter report-enter-d3">
            <MovementSection groups={movementGroups} />
          </div>
        )}

        <div className="report-enter report-enter-d4">
          <AttributionSection cards={attributionCards} />
        </div>

        <NextStepCTA
          heading={nextStep.heading}
          body={nextStep.body}
          primaryAction={{
            label: "Book your visit",
            href: "/dashboard?book=1",
          }}
          secondaryAction={{
            label: "Contact clinic support",
            href: "/dashboard/chat?assistant=support",
          }}
        />

        <ReportShareFooter
          shareText={locked ? "My SkinFit kAI skin report is being verified." : `SkinFit kAI: ${shareLine}`}
          onDownloadPdf={
            locked
              ? undefined
              : () => downloadKaiReportPdf(pdfData, `skinfit-kai-report-${scanId}.pdf`, doctorName)
          }
        />
      </FaceMapSection>
    </ReportShell>
    <GoogleReviewPrompt />
    </>
  );
}
