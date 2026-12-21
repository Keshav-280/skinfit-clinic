import { readSharedInvoice } from "@/src/lib/crm/share";

export const dynamic = "force-dynamic";

/** The invoice a clinic member sent to a client. Anyone with the link can read this one invoice. */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const page = await readSharedInvoice((await ctx.params).token).catch(() => null);
  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    // The page is plain markup and style: nothing in it may run a script or load from elsewhere.
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  };
  if (!page) {
    return new Response("<!DOCTYPE html><meta charset=utf-8><title>Invoice</title><p style=\"font:16px system-ui;padding:24px\">This invoice link is not valid or has expired. Please ask the clinic to send it again.</p>", { status: 404, headers });
  }
  return new Response(page, { headers });
}
