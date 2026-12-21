import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/src/db", () => ({ db: { execute: vi.fn() } }));

import { isShareToken, sharedInvoicePage } from "@/src/lib/crm/share";

describe("shared invoice link", () => {
  it("only accepts the long random codes it makes", () => {
    expect(isShareToken("abcdefghijklmnopqrstuvwx")).toBe(true);
    expect(isShareToken("short")).toBe(false);
    expect(isShareToken("abcdefghijklmnopqrstuvw/")).toBe(false);
    expect(isShareToken("../../etc/passwd/aaaaaaaaaa")).toBe(false);
  });

  it("builds a page that holds the invoice and its styles, and cannot break out of them", () => {
    const page = sharedInvoicePage('SFV/1"<x>', '<div class="idoc">Tax Invoice</div>', ".idoc{color:red}</style><script>alert(1)</script>");
    expect(page).toContain('<div class="idoc">Tax Invoice</div>');
    expect(page).toContain("noindex");
    expect(page).toContain("<title>Invoice SFV/1&quot;&lt;x&gt;</title>");
    expect(page).not.toMatch(/<\/style><script>/i);
    expect(page.match(/<style>/g)?.length).toBe(1);
  });
});
