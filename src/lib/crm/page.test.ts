import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const staff = vi.fn();
vi.mock("@/src/lib/auth/doctor-access", () => ({ getDoctorPortalStaff: () => staff() }));

import { crmPage } from "@/src/lib/crm/page";

describe("CRM page", () => {
  it("sends a logged-out visitor to a login address that stays on the same site", async () => {
    staff.mockResolvedValueOnce(null);
    const res = await crmPage("/crm");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("/clinic/login?next=%2Fcrm");
  });

  it("shows the CRM to staff", async () => {
    staff.mockResolvedValueOnce({ userId: "x" });
    const res = await crmPage("/crm");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
  });
});
