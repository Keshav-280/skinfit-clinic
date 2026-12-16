import type { ReportGlance } from "@/src/lib/report/reportGlance";
import { REPORT_CARD, REPORT_PILL } from "./reportCopy";

/** Short labelled lines the patient can read at a glance. */
export function ReportSummaryCard({ glance }: { glance: ReportGlance }) {
  return (
    <section className={`${REPORT_CARD} px-3.5 py-3`}>
      <span className={REPORT_PILL}>At a glance</span>
      {glance.intro ? (
        <p className="mt-2 text-[14px] font-semibold leading-snug text-[#1E2A4A]">{glance.intro}</p>
      ) : null}
      <dl className="mt-2 divide-y divide-[#EEF0F4]">
        {glance.lines.map((line) => (
          <div key={line.label} className="py-2">
            <dt className="text-[11px] font-semibold text-[#8B93A4]">{line.label}</dt>
            <dd className="whitespace-pre-line text-[13px] leading-snug text-[#1E2A4A]">{line.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
