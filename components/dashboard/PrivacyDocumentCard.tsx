"use client";

import { useState } from "react";
import {
  patientDashboardCard,
  patientMuted,
  patientSectionTitle,
} from "@/src/lib/patientDashboardTheme";

/** One short card on the profile. The detail lives in the downloadable document. */
export function PrivacyDocumentCard() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function download() {
    setBusy(true);
    setFailed(false);
    try {
      const { downloadPrivacyDocument } = await import("@/src/lib/privacyDocumentPdf");
      await downloadPrivacyDocument();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${patientDashboardCard} p-5 sm:p-6`}>
      <h2 className={patientSectionTitle}>Your data and privacy</h2>
      <p className={`mt-1 ${patientMuted}`}>
        What we collect, who sees it, and how to have your photos removed.
      </p>
      <button
        type="button"
        onClick={download}
        disabled={busy}
        className="mt-4 rounded-xl bg-[#1E1B31] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Preparing..." : "Download as PDF"}
      </button>
      {failed ? (
        <p role="alert" className="mt-2 text-sm text-[#B42318]">
          Could not make the document. Please try again.
        </p>
      ) : null}
    </section>
  );
}
