"use client";

import { useCallback, useState } from "react";
import { Download, Loader2, Share2 } from "lucide-react";

type ReportShareFooterProps = {
  shareText: string;
  /** Left out while the report is locked, as the PDF carries the scores and markings. */
  onDownloadPdf?: () => Promise<void>;
};

export function ReportShareFooter({
  shareText,
  onDownloadPdf,
}: ReportShareFooterProps) {
  const [shareError, setShareError] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const handleShare = useCallback(async () => {
    setShareError(null);
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title: "SkinFit kAI", text: shareText });
        return;
      }
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
        return;
      }
      setShareError("Sharing isn’t available on this device.");
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setShareError("Could not share right now.");
    }
  }, [shareText]);

  const handleDownloadPdf = useCallback(async () => {
    setPdfError(null);
    setPdfLoading(true);
    try {
      await onDownloadPdf?.();
    } catch (e) {
      console.error("[kai report pdf]", e);
      setPdfError(
        e instanceof Error ? e.message : "PDF download failed. Try again."
      );
    } finally {
      setPdfLoading(false);
    }
  }, [onDownloadPdf]);

  return (
    <footer data-pdf-screen-only className="flex flex-col gap-2 px-1 py-2">
      <div className={`grid gap-2 ${onDownloadPdf ? "grid-cols-2" : "grid-cols-1"}`}>
        <button
          type="button"
          onClick={() => void handleShare()}
          disabled={pdfLoading}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white/75 py-3 text-[13px] font-semibold text-[#1A2035] disabled:opacity-50"
        >
          <Share2 className="h-3.5 w-3.5" aria-hidden />
          Share
        </button>
        {onDownloadPdf ? (
          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={pdfLoading}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white/75 py-3 text-[13px] font-semibold text-[#5B6478] disabled:opacity-50"
          >
            {pdfLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden />
            )}
            {pdfLoading ? "PDF…" : "PDF"}
          </button>
        ) : null}
      </div>
      {shareError ? (
        <p className="text-center text-[11px] text-kai-low">{shareError}</p>
      ) : null}
      {pdfError ? (
        <p className="text-center text-[11px] text-kai-low">{pdfError}</p>
      ) : null}
      <p className="pt-0.5 text-center text-[10px] tracking-[0.04em] text-[#8B93A4]">
        {onDownloadPdf ? "Share has no face photos · PDF includes your scan photos" : "Share has no face photos"}
      </p>
    </footer>
  );
}
