import { PRIVACY_DOC_SECTIONS, PRIVACY_DOC_TITLE } from "@/src/lib/privacyDocument";
import { PRIVACY_POLICY_LAST_UPDATED } from "@/src/lib/clinicPublicContact";

/** Builds the privacy document as a PDF. */
export async function buildPrivacyDocument() {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const left = 18;
  const width = 174;
  const bottom = 280;
  let y = 24;

  const ensure = (needed: number) => {
    if (y + needed > bottom) {
      pdf.addPage();
      y = 22;
    }
  };

  pdf.setTextColor(30, 27, 49);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(20);
  pdf.text(PRIVACY_DOC_TITLE, left, y);
  y += 7;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.setTextColor(91, 102, 161);
  pdf.text(`Last updated ${PRIVACY_POLICY_LAST_UPDATED}`, left, y);
  y += 10;

  for (const section of PRIVACY_DOC_SECTIONS) {
    ensure(16);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.setTextColor(30, 27, 49);
    pdf.text(section.heading, left, y);
    y += 6;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10.5);
    for (const item of section.items) {
      const lines = pdf.splitTextToSize(item, width - 6) as string[];
      ensure(lines.length * 5 + 2);
      pdf.text("-", left, y);
      pdf.text(lines, left + 5, y);
      y += lines.length * 5 + 1.5;
    }
    y += 4;
  }

  return pdf;
}

/** Builds and saves it. Runs in the browser. */
export async function downloadPrivacyDocument(): Promise<void> {
  (await buildPrivacyDocument()).save("SkinFit-your-data-and-privacy.pdf");
}
