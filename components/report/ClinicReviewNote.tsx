import { ShieldCheck } from "lucide-react";

/** Sits on the photo of a staff-scored report. */
export function ClinicReviewBadge() {
  return (
    <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
      <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
      Reviewed by the SkinFit clinic team
    </p>
  );
}

/** The clinic's written note, shown with the report text. */
export function ClinicReviewNote({ note }: { note: string }) {
  return (
    <section className="rounded-2xl border border-[#1E1B31]/15 bg-white px-5 py-4">
      <p className="text-sm font-semibold text-[#1E1B31]">Note from the clinic</p>
      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#1E1B31]">{note}</p>
    </section>
  );
}
