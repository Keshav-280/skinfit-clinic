import { crmPage } from "@/src/lib/crm/page";

export const dynamic = "force-dynamic";

/** Older address of the CRM; /crm is the main one. */
export async function GET(request: Request) {
  return crmPage(request, "/crm");
}
