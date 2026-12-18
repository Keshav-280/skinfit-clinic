import { crmPage } from "@/src/lib/crm/page";

export const dynamic = "force-dynamic";

/** my.skinfitwellness.in/crm: the clinic CRM. Staff only. */
export async function GET(request: Request) {
  return crmPage(request, "/crm");
}
