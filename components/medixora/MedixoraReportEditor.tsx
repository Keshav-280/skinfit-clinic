"use client";

import type { ReportEdits } from "@/src/lib/medixora/edits";

const FIELD = "w-full rounded-xl border border-[#E4E6F0] bg-white px-3 py-2 text-sm text-[#1E1B31]";
const LABEL = "block text-xs font-semibold text-[#5B66A1]";

function Text({ label, value, onChange, rows }: { label: string; value: string; onChange: (v: string) => void; rows?: number }) {
  return (
    <label className={LABEL}>
      {label}
      {rows ? (
        <textarea className={`${FIELD} mt-1`} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className={`${FIELD} mt-1`} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

/** Every piece of text on page one of the report, for the doctor to correct before sending. */
export function MedixoraReportEditor({ edits, onChange }: { edits: ReportEdits; onChange: (e: ReportEdits) => void }) {
  const set = (patch: Partial<ReportEdits>) => onChange({ ...edits, ...patch });
  const setObservation = (i: number, patch: Partial<ReportEdits["observations"][number]>) =>
    set({ observations: edits.observations.map((o, at) => (at === i ? { ...o, ...patch } : o)) });
  return (
    <section className="space-y-3 rounded-2xl border border-[#E4E6F0] bg-white p-4">
      <h2 className="text-base font-semibold text-[#1E1B31]">Check and correct the report</h2>
      <p className="text-sm text-[#5B66A1]">
        What you see here is what the patient gets. Empty a box to leave that text out.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Text label="Age" value={edits.age} onChange={(age) => set({ age })} />
        <Text label="Gender" value={edits.gender} onChange={(gender) => set({ gender })} />
        <Text label="SkinFit score (0 to 100)" value={String(edits.overallScore)} onChange={(v) => set({ overallScore: Number(v.replace(/\D/g, "").slice(0, 3)) })} />
        <Text label="Skin type letters" value={edits.skinTypeCode} onChange={(skinTypeCode) => set({ skinTypeCode })} />
        <div className="sm:col-span-2">
          <Text label="Skin type in words" value={edits.skinTypePlain} onChange={(skinTypePlain) => set({ skinTypePlain })} />
        </div>
      </div>
      <Text label="About this skin type" rows={2} value={edits.skinTypeSummary} onChange={(skinTypeSummary) => set({ skinTypeSummary })} />
      {edits.observations.map((o, i) => (
        <div key={i} className="grid gap-3 rounded-xl bg-[#F7F7FB] p-3 sm:grid-cols-[1fr_6rem]">
          <Text label={`Observation ${i + 1}`} value={o.title} onChange={(title) => setObservation(i, { title })} />
          <Text label="Score" value={String(o.score)} onChange={(v) => setObservation(i, { score: Number(v.replace(/\D/g, "").slice(0, 3)) })} />
          <div className="sm:col-span-2">
            <Text label="Comment" rows={2} value={o.commentary} onChange={(commentary) => setObservation(i, { commentary })} />
          </div>
        </div>
      ))}
      <h3 className="pt-1 text-sm font-semibold text-[#1E1B31]">At a glance</h3>
      {edits.glance.map((g, i) => (
        <Text
          key={g.label}
          label={g.label}
          rows={Math.min(6, g.text.split("\n").length + 1)}
          value={g.text}
          onChange={(text) => set({ glance: edits.glance.map((x, at) => (at === i ? { ...x, text } : x)) })}
        />
      ))}
      <Text label="Closing note (printed only if there is room)" rows={3} value={edits.insight} onChange={(insight) => set({ insight })} />
    </section>
  );
}
