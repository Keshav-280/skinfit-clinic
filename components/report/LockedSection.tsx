import { Lock } from "lucide-react";
import { REPORT_CARD, REPORT_PILL } from "./reportCopy";

export const LOCKED_LINE = "This will be unlocked after verification by a qualified dermatologist.";

/** Stands in for a part of the report that the clinic has not yet checked. */
export function LockedSection({ title }: { title: string }) {
  return (
    <section className={`${REPORT_CARD} px-3.5 py-3`}>
      <span className={REPORT_PILL}>{title}</span>
      <p className="mt-2.5 flex items-center gap-2.5 text-[12.5px] leading-snug text-[#5B6478]">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F1F2F8] text-[#6B7280]" aria-hidden>
          <Lock className="h-4 w-4" />
        </span>
        {LOCKED_LINE}
      </p>
    </section>
  );
}
