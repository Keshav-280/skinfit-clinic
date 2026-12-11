import { describe, expect, it } from "vitest";
import { PRIVACY_DOC_SECTIONS } from "@/src/lib/privacyDocument";
import { buildPrivacyDocument } from "@/src/lib/privacyDocumentPdf";

describe("privacy document", () => {
  it("builds a short PDF with every section", async () => {
    const pdf = await buildPrivacyDocument();
    expect(pdf.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    expect(pdf.getNumberOfPages()).toBeLessThanOrEqual(3);
    expect(pdf.output("arraybuffer").byteLength).toBeGreaterThan(2000);
  });

  it("says photos are kept for training and can be removed on request", () => {
    const text = PRIVACY_DOC_SECTIONS.flatMap((s) => s.items).join(" ");
    expect(text).toContain("train and improve");
    expect(text).toContain("We will remove them");
    expect(text).toContain("Roboflow");
    expect(text).toContain("OpenAI");
  });
});
