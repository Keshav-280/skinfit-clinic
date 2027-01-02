import type { KaiReportParamRow } from "@/src/lib/kaiReportMapping";
import { currentSkinType, type SkinTypeCode } from "@/src/lib/report/priorities";
import { REPORT_CARD, REPORT_PILL } from "./reportCopy";

const ORDER = ["active_acne", "acne_scars", "pigmentation", "under_eye", "wrinkles", "sagging_volume"];
/** The six scores as bars: the longer, the better. */
export function SkinScoresCard({ parameters }: { parameters: KaiReportParamRow[] }) {
  const rows = ORDER.flatMap((key) => parameters.filter((p) => p.key === key));
  if (!rows.length) return null;
  return (
    <section className={`${REPORT_CARD} px-3.5 py-3`}>
      <span className={REPORT_PILL}>Your skin scores</span>
      <ul className="mt-3 space-y-2.5">
        {rows.map((p) => (
          <li key={p.key} className="grid grid-cols-[84px_1fr_28px] items-center gap-2.5">
            <span className="text-[12px] text-[#5B6478]">{p.shortName}</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-[#E4E6F0]" aria-hidden>
              <span className="block h-full rounded-full bg-[#1E1B31]" style={{ width: `${Math.max(0, Math.min(100, p.score100))}%` }} />
            </span>
            <span className="text-right text-[13px] font-bold tabular-nums text-[#1E1B31]">{p.score100}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2.5 text-center text-[11px] text-[#8B93A4]">A longer bar is better. 100 is the best.</p>
    </section>
  );
}

/** The clinic's four-letter skin type. */
export function SkinTypeCard({ skinType: saved }: { skinType: SkinTypeCode }) {
  const skinType = currentSkinType(saved);
  return (
    <section className={`${REPORT_CARD} px-3.5 py-3`}>
      <span className={REPORT_PILL}>Your skin type</span>
      <dl className="mt-2.5 grid grid-cols-4 gap-2">
        {skinType.words.map((word, i) => (
          <div key={word} className="rounded-2xl bg-[#1E1B31] px-1 py-2.5 text-center text-white">
            <dt className="font-headline text-xl font-bold leading-none">{skinType.code[i]}</dt>
            <dd className="mt-1 text-[10px] font-semibold opacity-90">{word}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
