export type ClinicDeviceReportKind = "medixora" | "inbody";

export function parseClinicDeviceReportKind(
  value: unknown
): ClinicDeviceReportKind | null {
  return value === "medixora" || value === "inbody" ? value : null;
}

/** Patients never see the in-clinic machine's name, including in titles and messages saved earlier. */
export function withoutDeviceName(text: string): string {
  return text.replace(/medi[\s_-]?xora/gi, "Skin analysis");
}

export function clinicDeviceReportLabel(kind: ClinicDeviceReportKind): string {
  return kind === "inbody" ? "InBody report" : "Skin analysis report";
}

/** Prefer the uploaded file name; fall back to Medixora / InBody for older rows. */
export function clinicDeviceReportDisplayTitle(
  title: string | null | undefined,
  kind?: ClinicDeviceReportKind | null
): string {
  const raw = title?.trim() ?? "";
  if (
    raw &&
    !/ - (Medixora|Skin analysis|InBody) report$/i.test(raw) &&
    raw.toLowerCase() !== "medixora report" &&
    raw.toLowerCase() !== "skin analysis report" &&
    raw.toLowerCase() !== "inbody report"
  ) {
    return withoutDeviceName(raw);
  }
  return withoutDeviceName((kind ? clinicDeviceReportLabel(kind) : raw) || "Clinic report");
}

export function sanitizeClinicReportFileName(
  name: string,
  fallbackExt: string
): string {
  const trimmed = name.replace(/[/\\?%*:|"<>]/g, "_").trim();
  const base = trimmed || `report.${fallbackExt}`;
  return base.slice(0, 255);
}

export type PatientDeviceReportRow = {
  id: string;
  title: string;
  reportKind: ClinicDeviceReportKind;
  createdAt: string;
  downloadUrl: string;
};
