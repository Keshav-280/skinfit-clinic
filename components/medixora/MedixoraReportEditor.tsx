"use client";

import Image from "next/image";
import { useLayoutEffect, useRef } from "react";
import type { ReportEdits } from "@/src/lib/medixora/edits";

const NAVY = "#2B2D5C";
const INK = "#282A46";
const MUTED = "#787A8A";
const CARD = "rounded-2xl border border-[#E1DED6] bg-white p-4";
const SECTION = "text-[11px] font-semibold uppercase tracking-[0.12em]";
const EDIT =
  "block w-full resize-none overflow-hidden rounded-md border border-transparent bg-transparent px-1 -mx-1 outline-none transition hover:border-dashed hover:border-[#B9B4A6] hover:bg-[#FFFBE6] focus:border-solid focus:border-[#3B6EF5] focus:bg-[#FFFBE6]";

/** A piece of report text that can be changed where it stands. Grows with what is typed. */
function Inline({
  value,
  onChange,
  label,
  className = "",
  style,
  lines,
  numeric,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  className?: string;
  style?: React.CSSProperties;
  /** Keep line breaks (the weekly goals are one per line). */
  lines?: boolean;
  numeric?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label={label}
      title="Click to change"
      value={value}
      inputMode={numeric ? "numeric" : undefined}
      onChange={(e) =>
        onChange(numeric ? e.target.value.replace(/\D/g, "").slice(0, 3) : lines ? e.target.value : e.target.value.replace(/\n/g, " "))
      }
      className={`${EDIT} ${className}`}
      style={style}
    />
  );
}

const dotFor = (score: number) =>
  score < 40
    ? { dot: "#D64545", pillBg: "#FCE8E8", pill: "#BA3A3A" }
    : score < 60
      ? { dot: "#E8A03C", pillBg: "#FCF4E4", pill: "#B07A24" }
      : { dot: "#4CAF50", pillBg: "#E8F5E9", pill: "#388446" };

const toScore = (v: string) => Number(v.replace(/\D/g, "").slice(0, 3));

/**
 * Page one of the report as the patient will get it, with every piece of text changeable where it
 * appears. The doctor sees the layout of the PDF, so they can check it by eye.
 */
export function MedixoraReportEditor({
  edits,
  onChange,
  patientName,
  scanDate,
}: {
  edits: ReportEdits;
  onChange: (e: ReportEdits) => void;
  patientName: string;
  scanDate?: string;
}) {
  const set = (patch: Partial<ReportEdits>) => onChange({ ...edits, ...patch });
  const setObservation = (i: number, patch: Partial<ReportEdits["observations"][number]>) =>
    set({ observations: edits.observations.map((o, at) => (at === i ? { ...o, ...patch } : o)) });

  return (
    <section aria-label="Report, check and correct" className="space-y-2">
      <div className="rounded-xl border border-[#E4E6F0] bg-white px-4 py-3">
        <h2 className="text-base font-semibold text-[#1E1B31]">Check and correct the report</h2>
        <p className="text-sm text-[#5B66A1]">
          This is page one as the patient gets it. Click any text or number to change it. Clear a box to leave that text out.
        </p>
      </div>

      <div className="mx-auto max-w-[860px] rounded-2xl p-4 sm:p-6" style={{ background: "#F5F2EA", color: INK }}>
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white px-4 py-3">
          <Image src="/branding/skinfit-wellness-logo.svg" alt="SkinFit Wellness" width={560} height={135} className="h-8 w-auto" />
          <div className="text-right">
            <p className="text-[13px]" style={{ color: NAVY }}>Your personal skin analysis</p>
            {scanDate ? <p className="text-xs" style={{ color: "#D88B6B" }}>{scanDate}</p> : null}
          </div>
        </header>

        <div className={`${CARD} mt-3 flex flex-wrap items-end justify-between gap-3`}>
          <div className="min-w-[10rem]">
            <p className="font-headline text-xl font-semibold" style={{ color: NAVY }}>{patientName}</p>
            <p className="text-xs" style={{ color: MUTED }}>The name comes from the patient&apos;s record.</p>
          </div>
          <div className="flex gap-4 text-sm">
            <label className="w-20">
              <span className="block text-[11px]" style={{ color: MUTED }}>Age</span>
              <Inline label="Age" value={edits.age} numeric onChange={(age) => set({ age })} className="font-semibold" />
            </label>
            <label className="w-28">
              <span className="block text-[11px]" style={{ color: MUTED }}>Gender</span>
              <Inline label="Gender" value={edits.gender} onChange={(gender) => set({ gender })} className="font-semibold" />
            </label>
          </div>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-[56fr_44fr]">
          <div className="space-y-3">
            <div className={CARD}>
              <p className={SECTION} style={{ color: MUTED }}>Your skin type</p>
              <Inline label="Skin type letters" value={edits.skinTypeCode} onChange={(v) => set({ skinTypeCode: v.toUpperCase() })} className="mt-1 text-[28px] font-bold leading-tight" style={{ color: NAVY }} />
              <Inline label="Skin type in words" value={edits.skinTypePlain} onChange={(skinTypePlain) => set({ skinTypePlain })} className="text-[13px]" style={{ color: MUTED }} />
              <Inline label="About this skin type" value={edits.skinTypeSummary} onChange={(skinTypeSummary) => set({ skinTypeSummary })} className="mt-2 text-[13px] leading-snug" />
            </div>

            <div className={CARD}>
              <p className={SECTION} style={{ color: MUTED }}>Top 3 observations</p>
              <ul className="mt-2 divide-y divide-[#E8E5DD]">
                {edits.observations.map((o, i) => {
                  const c = dotFor(o.score);
                  return (
                    <li key={i} className="flex gap-3 py-3 first:pt-1 last:pb-0">
                      <span aria-hidden className="mt-2 h-3 w-3 shrink-0 rounded-full" style={{ background: c.dot }} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <Inline label={`Observation ${i + 1}`} value={o.title} onChange={(title) => setObservation(i, { title })} className="text-[15px] font-bold" style={{ color: NAVY }} />
                          <span className="flex shrink-0 items-center gap-1 rounded-full px-3 py-0.5 text-xs font-bold" style={{ background: c.pillBg, color: c.pill }}>
                            score
                            <input
                              aria-label={`Observation ${i + 1} score`}
                              inputMode="numeric"
                              value={String(o.score)}
                              onChange={(e) => setObservation(i, { score: toScore(e.target.value) })}
                              className="w-8 rounded bg-transparent text-center font-bold outline-none focus:bg-white"
                            />
                          </span>
                        </div>
                        <Inline label={`Observation ${i + 1} comment`} value={o.commentary} onChange={(commentary) => setObservation(i, { commentary })} className="mt-1 text-[12.5px] leading-snug" />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          <div className="space-y-3">
            <div className={`${CARD} text-center`}>
              <p className={SECTION} style={{ color: MUTED }}>SkinFit score</p>
              <div className="mx-auto mt-3 flex w-40 items-baseline justify-center gap-1">
                <input
                  aria-label="SkinFit score"
                  inputMode="numeric"
                  value={String(edits.overallScore)}
                  onChange={(e) => set({ overallScore: toScore(e.target.value) })}
                  className="w-24 rounded-md border border-transparent bg-transparent text-center text-[44px] font-bold leading-none outline-none hover:border-dashed hover:border-[#B9B4A6] hover:bg-[#FFFBE6] focus:border-solid focus:border-[#3B6EF5] focus:bg-[#FFFBE6]"
                  style={{ color: NAVY }}
                />
                <span className="text-sm" style={{ color: MUTED }}>/100</span>
              </div>
              <p className="mt-2 text-xs" style={{ color: MUTED }}>Scores are out of 100. 100 is the best and 1 is the lowest.</p>
            </div>
            <div className={`${CARD} text-center`}>
              <p className="text-[13px] font-bold" style={{ color: NAVY }}>Comprehensive Analysis</p>
              <p className="mt-2 text-xs" style={{ color: MUTED }}>The chart of all measures is drawn on the PDF from the machine&apos;s own results.</p>
            </div>
          </div>
        </div>

        {edits.glance.length ? (
          <div className={`${CARD} mt-3`}>
            <p className={SECTION} style={{ color: MUTED }}>At a glance</p>
            <dl className="mt-2 divide-y divide-[#E8E5DD]">
              {edits.glance.map((g, i) => (
                <div key={g.label} className="grid gap-1 py-2 sm:grid-cols-[9rem_1fr] sm:gap-3">
                  <dt className="text-[12.5px] font-bold" style={{ color: NAVY }}>{g.label}</dt>
                  <dd>
                    <Inline
                      lines
                      label={g.label}
                      value={g.text}
                      onChange={(text) => set({ glance: edits.glance.map((x, at) => (at === i ? { ...x, text } : x)) })}
                      className="text-[13px] leading-snug"
                    />
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}

        <div className="mt-3 rounded-2xl p-4" style={{ background: "#FBF9F4", border: "1px solid #E1DED6" }}>
          <p className={SECTION} style={{ color: MUTED }}>Closing note, printed only if there is room</p>
          <Inline lines label="Closing note" value={edits.insight} onChange={(insight) => set({ insight })} className="mt-1 text-[13px] leading-snug" />
        </div>
      </div>
    </section>
  );
}
