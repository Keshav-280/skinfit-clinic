import { describe, expect, it, vi } from "vitest";
import { WA_TEMPLATES, cleanParam, renderTemplate, templateName, templateValues, type WaTemplateKey } from "@/src/lib/whatsapp/templates";
import { buildTemplatePayload, maskNumber, toWhatsAppNumber } from "@/src/lib/whatsapp/cloudApi";
import { runNotify as notifyWhatsApp, type NotifyDeps } from "@/src/lib/whatsapp/notifyCore";

describe("WhatsApp templates", () => {
  it("have one value for each {{n}} in the text, with examples to submit to Meta", () => {
    for (const t of Object.values(WA_TEMPLATES)) {
      const slots = [...t.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
      expect(slots, t.key).toEqual(t.params.map((_, i) => i + 1));
      expect(t.example).toHaveLength(t.params.length);
      expect(t.name).toMatch(/^[a-z0-9_]+$/);
      // Meta does not allow a value at the very start or end of the text.
      expect(t.body.startsWith("{{") || t.body.endsWith("}}"), t.key).toBe(false);
      // Generic on purpose: no scores or health details.
      expect(t.body).not.toMatch(/\d{2}\s*\/\s*100|score|pimple|acne|dark spot/i);
    }
  });
  it("clean values and fill the text in order", () => {
    expect(cleanParam("  Asha \n\t  Rao  ")).toBe("Asha Rao");
    expect(templateValues("report_ready", { name: "Asha", link: "https://x.y/z" })).toEqual(["Asha", "https://x.y/z"]);
    expect(templateValues("report_ready", { name: "Asha" })).toBeNull();
    expect(renderTemplate("appointment_reminder", ["Asha", "Monday", "11 am"])).toContain("on Monday at 11 am");
    expect(templateName("report_ready", {})).toBe("skinfit_report_ready");
    expect(templateName("report_ready", { WHATSAPP_TEMPLATE_REPORT_READY: " my_name " })).toBe("my_name");
  });
});

describe("WhatsApp numbers and payload", () => {
  it("accepts a real mobile and rejects anything else", () => {
    expect(toWhatsAppNumber("+91", "98765 43210")).toBe("919876543210");
    expect(toWhatsAppNumber(null, "09876543210")).toBe("919876543210");
    expect(toWhatsAppNumber("+44", "7700900123")).toBe("447700900123");
    expect(toWhatsAppNumber("+91", "12345")).toBeNull();
    expect(toWhatsAppNumber("+91", "")).toBeNull();
    expect(toWhatsAppNumber("+91", null)).toBeNull();
    expect(maskNumber("919876543210")).toBe("********3210");
  });
  it("builds the template message Meta expects", () => {
    const p = buildTemplatePayload("919876543210", "report_ready", ["Asha", "https://x.y/z"], {});
    expect(p).toEqual({
      messaging_product: "whatsapp",
      to: "919876543210",
      type: "template",
      template: {
        name: "skinfit_report_ready",
        language: { code: "en" },
        components: [{ type: "body", parameters: [{ type: "text", text: "Asha" }, { type: "text", text: "https://x.y/z" }] }],
      },
    });
  });
});

function deps(over: Partial<NotifyDeps> = {}): NotifyDeps & { sent: Array<[string, WaTemplateKey, string[]]> } {
  const sent: Array<[string, WaTemplateKey, string[]]> = [];
  return {
    sent,
    configured: () => true,
    choice: async () => true,
    phone: async () => ({ countryCode: "+91", phone: "9876543210" }),
    claim: async () => "row-1",
    send: async (to, t, v) => {
      sent.push([to, t, v]);
      return { ok: true, messageId: "wamid.1" };
    },
    finish: vi.fn(async () => undefined),
    ...over,
  };
}
const input = { userId: "u1", template: "report_ready" as const, values: { name: "Asha", link: "https://x.y/z" }, dedupeKey: "report_ready:5" };

describe("sending only when allowed", () => {
  it("sends when set up, agreed, with a number and not sent before", async () => {
    const d = deps();
    expect(await notifyWhatsApp(input, d)).toEqual({ sent: true });
    expect(d.sent).toEqual([["919876543210", "report_ready", ["Asha", "https://x.y/z"]]]);
    expect(d.finish).toHaveBeenCalledWith("row-1", { ok: true, messageId: "wamid.1" });
  });
  it("sends nothing without set-up, a yes, a number, every value, or when already sent", async () => {
    for (const [over, reason, vals] of [
      [{ configured: () => false }, "NOT_CONFIGURED"],
      [{ choice: async () => null }, "NO_CONSENT"],
      [{ choice: async () => false }, "NO_CONSENT"],
      [{ phone: async () => ({ countryCode: "+91", phone: "123" }) }, "NO_NUMBER"],
      [{ claim: async () => null }, "ALREADY_SENT"],
      [{}, "MISSING_VALUE", { name: "Asha" }],
    ] as Array<[Partial<NotifyDeps>, string, Record<string, string>?]>) {
      const d = deps(over);
      const r = await notifyWhatsApp({ ...input, values: vals ?? input.values }, d);
      expect(r).toEqual({ sent: false, reason });
      expect(d.sent).toHaveLength(0);
    }
  });
  it("never throws, and records a rejected send as failed", async () => {
    const boom = deps({ choice: async () => { throw new Error("db down"); } });
    expect(await notifyWhatsApp(input, boom)).toEqual({ sent: false, reason: "FAILED" });
    const rejected = deps({ send: async () => ({ ok: false, reason: "REJECTED", detail: "131026" }) });
    expect(await notifyWhatsApp(input, rejected)).toEqual({ sent: false, reason: "FAILED" });
    expect(rejected.finish).toHaveBeenCalledWith("row-1", { ok: false, reason: "REJECTED", detail: "131026" });
  });
});
