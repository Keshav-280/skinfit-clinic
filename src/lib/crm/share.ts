import "server-only";
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/src/db";

/**
 * A link to one invoice that staff can send to a client. The link holds a long random code (it cannot be
 * guessed), shows only that one invoice and stops working after SHARE_DAYS days.
 */
export const SHARE_DAYS = 60;
export const MAX_SHARE_BYTES = 400_000;
export const isShareToken = (t: string) => /^[A-Za-z0-9_-]{24}$/.test(t);

let ready = false;
async function ensureTable() {
  if (ready) return;
  await db.execute(sql`CREATE TABLE IF NOT EXISTS crm_shared_invoices (
    token text PRIMARY KEY,
    invoice_no text NOT NULL,
    page text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
  )`);
  ready = true;
}

const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** The page the client sees: the invoice and the invoice's own styles, nothing else. */
export function sharedInvoicePage(invoiceNo: string, invoiceHtml: string, css: string): string {
  const safeCss = css.replace(/<\/?style/gi, "");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Invoice ${escHtml(invoiceNo)}</title><style>body{margin:0;padding:16px;background:#fff;font:14px/1.45 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:#1E1B31}${safeCss}</style></head><body>${invoiceHtml}</body></html>`;
}

export async function createSharedInvoice(invoiceNo: string, page: string): Promise<string> {
  await ensureTable();
  const token = randomBytes(18).toString("base64url");
  await db.execute(
    sql`INSERT INTO crm_shared_invoices (token, invoice_no, page, expires_at)
        VALUES (${token}, ${invoiceNo.slice(0, 60)}, ${page}, now() + (${SHARE_DAYS} || ' days')::interval)`
  );
  return token;
}

export async function readSharedInvoice(token: string): Promise<string | null> {
  if (!isShareToken(token)) return null;
  await ensureTable();
  const res = await db.execute(sql`SELECT page FROM crm_shared_invoices WHERE token = ${token} AND expires_at > now()`);
  const row = (res.rows ?? [])[0] as { page?: unknown } | undefined;
  return typeof row?.page === "string" ? row.page : null;
}
