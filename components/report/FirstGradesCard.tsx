import { CONCERNS, type Marks } from "@/src/lib/grading/rules";
import { REPORT_CARD, REPORT_PILL } from "./reportCopy";

const WORDS: Record<string, string> = { A: "None", B: "Mild", C: "Moderate", D: "Severe" };
const TONE: Record<string, string> = {
  A: "bg-[#E3F1E9] text-[#2F6B4A]",
  B: "bg-[#EDF3E3] text-[#4F6B2F]",
  C: "bg-[#FBEFD9] text-[#8A5A12]",
  D: "bg-[#F6E0DB] text-[#8A3D2C]",
};

/** The grades shown straight after a scan, before the clinic has checked it. Null while being read. */
export function FirstGradesCard({ grades }: { grades: Marks | null }) {
  return (
    <section className={`${REPORT_CARD} px-3.5 py-3`}>
      <span className={REPORT_PILL}>Your grades</span>
      {grades ? (
        <ul className="mt-2 divide-y divide-[#EEF0F4]">
          {CONCERNS.map(([key, label]) => {
            const g = grades[key];
            return g && WORDS[g] ? (
              <li key={key} className="flex items-center gap-3 py-2">
                <span className="flex-1 text-[13px] text-[#1E2A4A]">{label}</span>
                <span className="text-[11.5px] text-[#8B93A4]">{WORDS[g]}</span>
                <span className={`flex h-8 w-8 items-center justify-center rounded-lg text-[15px] font-bold ${TONE[g]}`}>{g}</span>
              </li>
            ) : null;
          })}
        </ul>
      ) : (
        <p className="mt-2 text-[13px] leading-snug text-[#6B7280]">Your grades are being prepared. This page updates by itself.</p>
      )}
      <p className="mt-2 text-[11px] leading-snug text-[#8B93A4]">First estimate. A qualified dermatologist will verify it.</p>
    </section>
  );
}
