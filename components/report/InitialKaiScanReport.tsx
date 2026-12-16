"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { ConcernChipId } from "@/components/dashboard/ConcernChips";
import { dismissUnreadReadyScan } from "@/src/lib/scanJobNotifications";
import type {
  DetectionRegion,
  ProxyRegion,
  WrinkleLine,
} from "@/src/lib/scanDetectionRegions";
import type { KaiReportParamRow } from "@/src/lib/kaiReportMapping";
import { ReportShell } from "./ReportShell";
import { ReportAutoRefresh } from "./ReportAutoRefresh";
import { ReportHero } from "./ReportHero";
import { FaceMapSection } from "./FaceMapSection";
import type { ZoomMarks } from "@/src/lib/report/markZoom";
import { ParameterTiles } from "./ParameterTiles";
import { TakeawayCard } from "./TakeawayCard";
import { SkinRadarCard, SkinTypeCard } from "./SkinProfileCards";
import type { SkinTypeCode } from "@/src/lib/report/priorities";
import { ReportSummaryCard } from "./ReportSummaryCard";
import type { ReportGlance } from "@/src/lib/report/reportGlance";
import { ActionItem } from "./ActionItem";
import { NextStepCTA } from "./NextStepCTA";
import { ReportShareFooter } from "./ReportShareFooter";
import { GoogleReviewPrompt } from "./GoogleReviewPrompt";
import { REPORT_CARD, REPORT_PILL, watchTitle } from "./reportCopy";
import type { ReportFocusAction } from "@/src/lib/report/reportFocusActions";
import {
  downloadKaiReportPdf,
  pdfParamsFromRows,
  type KaiReportPdfData,
} from "@/src/lib/report/kaiReportPdf";

export type InitialKaiScanReportProps = {
  scanId: number;
  grade: string;
  headline: string;
  scanDateLabel: string;
  position: number;
  subtitle: string;
  synthesis: string;
  glance?: ReportGlance | null;
  skinType?: SkinTypeCode | null;
  baselineBody: string;
  actions: ReportFocusAction[];
  parameters: KaiReportParamRow[];
  scanImages: Array<{ url: string; label: string; poseId?: string }>;
  zoomMarks?: ZoomMarks | null;
  detectionRegions: DetectionRegion[];
  detectionRegionsByPose?: Record<string, DetectionRegion[]>;
  wrinkleLines: WrinkleLine[];
  wrinkleMaskUrl?: string | null;
  maskExportVersion?: number | null;
  proxyRegions: ProxyRegion[];
  isExistingPatient: boolean;
  doctorName: string;
  /** Report photos already have v18 dashed circles baked in. */
  bakedSpotAnnotations?: boolean;
  /** The AI is still writing this report in the background. */
  aiPending?: boolean;
};

export function InitialKaiScanReport({
  scanId,
  grade,
  headline,
  scanDateLabel,
  position,
  subtitle,
  synthesis,
  glance,
  skinType,
  baselineBody,
  actions,
  parameters,
  scanImages,
  zoomMarks,
  detectionRegions,
  detectionRegionsByPose,
  wrinkleLines,
  wrinkleMaskUrl,
  maskExportVersion,
  proxyRegions,
  isExistingPatient,
  doctorName,
  bakedSpotAnnotations = false,
  aiPending = false,
}: InitialKaiScanReportProps) {
  const reportRef = useRef<HTMLDivElement>(null);
  const [concern, setConcern] = useState<ConcernChipId>("all");
  const [openParam, setOpenParam] = useState<string | null>(null);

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

  const watchChips = [...parameters]
    .sort((a, b) => b.severity - a.severity)
    .slice(0, 2)
    .map((p) => ({
      name: p.shortName,
      grade: p.grade,
      color: p.gradeColor,
      id: p.concernChipId ?? undefined,
    }));

  function selectConcern(id: ConcernChipId) {
    setConcern(id);
    const match = parameters.find((p) => p.concernChipId === id);
    setOpenParam(match?.key ?? null);
  }

  function selectParam(key: string | null) {
    setOpenParam(key);
    const p = parameters.find((x) => x.key === key);
    setConcern(p?.concernChipId ?? "all");
  }

  const primary = isExistingPatient
    ? {
        label: "Contact clinic support",
        href: "/dashboard/chat?assistant=support",
      }
    : {
        label: "Book an in-clinic skin analysis",
        href: "/dashboard?book=1",
      };

  const secondary = isExistingPatient
    ? {
        label: "Book an in-clinic skin analysis",
        href: "/dashboard?book=1",
      }
    : {
        label: "Contact clinic support",
        href: "/dashboard/chat?assistant=support",
      };

  const ctaHeading = isExistingPatient
    ? "Talk through these results"
    : "See what the phone can’t reach";

  const ctaBody = isExistingPatient
    ? "Your doctor can go through this with you."
    : "A clinic skin analysis measures what the phone can’t - hydration, bacteria, sensitivity.";

  const pdfData: KaiReportPdfData = {
    kind: "initial",
    title: watchTitle(parameters),
    headline,
    grade,
    metaLeft: "Baseline scan",
    metaRight: scanDateLabel,
    badge: { label: "Starting line", type: "flat" },
    subtitle,
    position: { current: position },
    scanImages: scanImages.map((s) => ({ url: s.url, label: s.label })),
    glance,
    skinType,
    parameters: pdfParamsFromRows(parameters),
    actions,
    actionsHeading: "Start with these",
    nextStep: { heading: ctaHeading, body: ctaBody },
    primary,
    secondary,
    takeaway: synthesis || baselineBody,
  };

  return (
    <>
    <ReportShell reportRef={reportRef}>
      <ReportAutoRefresh enabled={aiPending} floating />
      <FaceMapSection
        scanImages={scanImages}
        zoomMarks={zoomMarks}
        detectionRegions={detectionRegions}
        detectionRegionsByPose={detectionRegionsByPose}
        wrinkleLines={wrinkleLines}
        wrinkleMaskUrl={wrinkleMaskUrl}
        maskExportVersion={maskExportVersion}
        proxyRegions={proxyRegions}
        bakedSpotAnnotations={bakedSpotAnnotations}
        parameterGrades={chips}
        activeConcern={concern}
        onConcernChange={selectConcern}
        cover={{
          grade,
          position,
          title: watchTitle(parameters),
          badge: { label: "Starting line", type: "flat" },
          meta: { left: "Baseline scan", right: scanDateLabel },
        }}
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
        <div className="report-enter report-enter-d1">
          <ReportHero
            layout="bar"
            grade={grade}
            title={watchTitle(parameters)}
            headline={headline}
            meta={{ left: "Baseline scan", right: scanDateLabel }}
            movementBadge={{ label: "Starting line", type: "flat" }}
            positionBar={{ current: position }}
            subtitle={subtitle}
            watchChips={watchChips}
            onWatchChip={selectConcern}
          />
        </div>

        <p className="mx-auto w-fit rounded-full bg-white px-3 py-1.5 text-center text-[11px] font-medium text-[#5B6478] ring-1 ring-[#E4E6F0]">
          Scores are out of 100. 100 is the best and 1 is the lowest.
        </p>

        {skinType ? <SkinTypeCard skinType={skinType} /> : null}
        <SkinRadarCard parameters={parameters} />

        <div className="report-enter report-enter-d2">
          <ParameterTiles
            parameters={parameters}
            activeKey={openParam}
            onSelect={selectParam}
          />
        </div>

        <div className="report-enter report-enter-d3">
          {glance ? <ReportSummaryCard glance={glance} /> : <TakeawayCard text={synthesis || baselineBody} />}
        </div>

        <section className={`report-enter report-enter-d4 ${REPORT_CARD} px-3.5 py-3`}>
          <div className="mb-1 flex items-center justify-between">
            <span className={REPORT_PILL}>Start with these</span>
            <span className="text-[11px] font-medium text-[#8B93A4]">
              Free steps
            </span>
          </div>
          <div>
            {actions.map((action, i) => (
              <ActionItem
                key={i}
                number={i + 1}
                title={action.title}
                detail={action.detail}
                last={i === actions.length - 1}
              />
            ))}
          </div>
        </section>

        <div className="report-enter report-enter-d5">
          <NextStepCTA
            heading={ctaHeading}
            body={ctaBody}
            primaryAction={primary}
            secondaryAction={secondary}
          />
        </div>

        <ReportShareFooter
          shareText={`My SkinFit starting point: ${grade}/100. ${headline}`}
          onDownloadPdf={() =>
            downloadKaiReportPdf(
              pdfData,
              `skinfit-kai-report-${scanId}.pdf`,
              doctorName
            )
          }
        />
      </FaceMapSection>
    </ReportShell>
    <GoogleReviewPrompt />
    </>
  );
}
