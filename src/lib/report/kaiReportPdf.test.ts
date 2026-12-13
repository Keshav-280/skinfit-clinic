import { describe, expect, it } from "vitest";
import { buildKaiReportPdf, type KaiReportPdfData } from "@/src/lib/report/kaiReportPdf";

const base: KaiReportPdfData = {
  kind: "update",
  title: "Dark spots to watch",
  headline: "Your skin held steady.",
  grade: "72",
  metaLeft: "Week 2",
  metaRight: "09 Dec 2026",
  badge: { label: "Holding", type: "flat" },
  subtitle: "",
  position: { current: 72, previous: 70 },
  scanImages: [],
  parameters: [],
  actions: [],
  actionsHeading: "Focus next week",
  nextStep: { heading: "Book", body: "Book a visit." },
  primary: { label: "Book", href: "/" },
  secondary: { label: "Help", href: "/" },
};
const loaders = { image: async () => null, logo: async () => null };
const textOf = (pdf: Awaited<ReturnType<typeof buildKaiReportPdf>>) =>
  // jsPDF keeps drawn text in each page's content stream
  Buffer.from(pdf.output("arraybuffer")).toString("latin1");

describe("report PDF at a glance", () => {
  it("prints the labelled lines, and not the old takeaway, when the card exists", async () => {
    const pdf = await buildKaiReportPdf(
      {
        ...base,
        takeaway: "OLDTAKEAWAYTEXT",
        glance: { intro: "Hi Asha. Your dark spots look lighter.", lines: [{ label: "Focus Areas", text: "Breakouts: cheeks." }] },
      },
      "",
      loaders
    );
    const out = textOf(pdf);
    expect(out).toContain("At a glance");
    expect(out).toContain("Breakouts: cheeks.");
    expect(out).not.toContain("OLDTAKEAWAYTEXT");
  });

  it("keeps the old takeaway when there is no card", async () => {
    const out = textOf(await buildKaiReportPdf({ ...base, kind: "initial", takeaway: "OLDTAKEAWAYTEXT" }, "", loaders));
    expect(out).toContain("OLDTAKEAWAYTEXT");
    expect(out).not.toContain("At a glance");
  });
});
