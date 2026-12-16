import type { KaiReportParamRow } from "@/src/lib/kaiReportMapping";
import type { SkinTypeCode } from "@/src/lib/report/priorities";
import { REPORT_CARD, REPORT_PILL } from "./reportCopy";

const ORDER = ["active_acne", "acne_scars", "pigmentation", "under_eye", "wrinkles", "sagging_volume"];
const R = 88;
const CX = 160;
const CY = 128;

const point = (i: number, n: number, value: number) => {
  const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const r = (R * Math.max(0, Math.min(100, value))) / 100;
  return [CX + r * Math.cos(angle), CY + r * Math.sin(angle)] as const;
};

/** The six scores as a web graph: the further out, the better. */
export function SkinRadarCard({ parameters }: { parameters: KaiReportParamRow[] }) {
  const rows = ORDER.flatMap((key) => parameters.filter((p) => p.key === key));
  const n = rows.length;
  if (n < 3) return null;
  const ring = (value: number) => rows.map((_, i) => point(i, n, value).join(",")).join(" ");
  return (
    <section className={`${REPORT_CARD} px-3.5 py-3`}>
      <span className={REPORT_PILL}>Your skin web</span>
      <svg
        viewBox="0 0 320 262"
        className="mx-auto mt-2 w-full max-w-[360px]"
        role="img"
        aria-label={`Scores out of 100: ${rows.map((p) => `${p.shortName} ${p.score100}`).join(", ")}`}
      >
        {[20, 40, 60, 80, 100].map((v) => (
          <polygon key={v} points={ring(v)} fill="none" stroke="#E4E6F0" strokeWidth="1" />
        ))}
        {rows.map((p, i) => {
          const [x, y] = point(i, n, 100);
          return <line key={p.key} x1={CX} y1={CY} x2={x} y2={y} stroke="#E4E6F0" strokeWidth="1" />;
        })}
        <polygon
          points={rows.map((p, i) => point(i, n, p.score100).join(",")).join(" ")}
          fill="#1E1B31"
          fillOpacity="0.14"
          stroke="#1E1B31"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {rows.map((p, i) => {
          const [x, y] = point(i, n, p.score100);
          const [lx, ly] = point(i, n, 100);
          const side = Math.round(lx - CX);
          const anchor = side > 5 ? "start" : side < -5 ? "end" : "middle";
          const tx = lx + (side > 5 ? 8 : side < -5 ? -8 : 0);
          const ty = ly + (side === 0 ? (ly < CY ? -18 : 16) : -2);
          return (
            <g key={p.key}>
              <circle cx={x} cy={y} r="3" fill="#1E1B31" />
              <text x={tx} y={ty} textAnchor={anchor} fontSize="10.5" fill="#6B7280">
                {p.shortName}
              </text>
              <text x={tx} y={ty + 13} textAnchor={anchor} fontSize="12.5" fontWeight="700" fill="#1E1B31">
                {p.score100}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="text-center text-[11px] text-[#8B93A4]">Further from the centre is better. 100 is the best.</p>
    </section>
  );
}

/** The clinic's four-letter skin type. */
export function SkinTypeCard({ skinType }: { skinType: SkinTypeCode }) {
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
