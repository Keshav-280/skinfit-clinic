import { Lock } from "lucide-react";
import { FIRST_LOOK_LOCKED_LINE, FIRST_LOOK_LOCKED_SECTIONS } from "@/src/lib/scanReview/firstLookRules";

/** The parts of the full report that open after the clinic's dermatologist has reviewed the scan. */
export function FirstLookLockedSections() {
  return (
    <ul className="space-y-2.5" aria-label="Sections that unlock after the clinic's review">
      {FIRST_LOOK_LOCKED_SECTIONS.map((title) => (
        <li
          key={title}
          className="flex items-start gap-3 rounded-2xl border border-[#E4E6F0] bg-white/70 px-4 py-3"
        >
          <span
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F1F2F8] text-[#6B7280]"
            aria-hidden
          >
            <Lock className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold text-[#1E1B31]">{title}</h3>
            <p className="mt-0.5 text-[12.5px] leading-snug text-[#6B7280]">{FIRST_LOOK_LOCKED_LINE}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
