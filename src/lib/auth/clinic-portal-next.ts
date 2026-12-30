const CLINIC_PORTAL_DEFAULT = "/clinic/requests";

/** Safe post-login path for the minimal clinic portal. */
export function sanitizeClinicPortalNext(
  next: string | null | undefined
): string {
  if (!next || typeof next !== "string") return CLINIC_PORTAL_DEFAULT;
  const trimmed = next.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return CLINIC_PORTAL_DEFAULT;
  }
  const medixora = /^\/medixora-reports(\/[A-Za-z0-9-]*)?$/.test(trimmed);
  if (trimmed === "/crm" || trimmed === "/whatsapp-test" || trimmed === "/grading" || trimmed === "/ai-grades") return trimmed; // the clinic CRM, WhatsApp test page, photo grading and AI grades
  if (!medixora && !trimmed.startsWith("/clinic/")) return CLINIC_PORTAL_DEFAULT;
  if (trimmed === "/clinic/login") return CLINIC_PORTAL_DEFAULT;
  return trimmed;
}

export function clinicPortalLoginUrl(origin: string, returnPath: string): URL {
  const login = new URL("/clinic/login", origin);
  login.searchParams.set("next", sanitizeClinicPortalNext(returnPath));
  return login;
}
