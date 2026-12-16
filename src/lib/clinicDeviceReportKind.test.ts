import { describe, expect, it } from "vitest";
import {
  clinicDeviceReportDisplayTitle,
  clinicDeviceReportLabel,
  withoutDeviceName,
} from "@/src/lib/clinicDeviceReportKind";

describe("patients never see the machine's name", () => {
  it("renames the label and titles saved earlier", () => {
    expect(clinicDeviceReportLabel("medixora")).toBe("Skin analysis report");
    expect(clinicDeviceReportDisplayTitle("Priya - Medixora report", "medixora")).toBe("Skin analysis report");
    expect(clinicDeviceReportDisplayTitle("Medixora_Report_12.pdf", "medixora")).toBe("Skin analysis_Report_12.pdf");
    expect(withoutDeviceName('Your MediXora report "medixora.pdf" is ready.')).not.toMatch(/medixora/i);
  });
  it("leaves other titles alone", () => {
    expect(clinicDeviceReportDisplayTitle("Skin Analysis Report - 3 Dec 2026", "medixora")).toBe("Skin Analysis Report - 3 Dec 2026");
    expect(clinicDeviceReportDisplayTitle("", "inbody")).toBe("InBody report");
  });
});
