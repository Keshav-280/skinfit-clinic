/**
 * The rules for sending one WhatsApp template message to a patient, with no database in it so they
 * can be tested. The message goes out only when every condition holds: the app is set up, the
 * patient said yes, they have a real phone number, and this exact message was not sent before.
 * It never throws, so a WhatsApp problem can never break the action that triggered it.
 */
import { toWhatsAppNumber, type WaSendResult } from "@/src/lib/whatsapp/cloudApi";
import { templateValues, type WaTemplateKey } from "@/src/lib/whatsapp/templates";

export type NotifyResult =
  | { sent: true }
  | { sent: false; reason: "NOT_CONFIGURED" | "NO_CONSENT" | "NO_NUMBER" | "MISSING_VALUE" | "ALREADY_SENT" | "FAILED" };

export type NotifyDeps = {
  configured: () => boolean;
  choice: (userId: string) => Promise<boolean | null>;
  phone: (userId: string) => Promise<{ countryCode: string | null; phone: string | null } | null>;
  /** Reserves this message so it is never sent twice. Returns an id, or null when it was already reserved. */
  claim: (userId: string, template: WaTemplateKey, dedupeKey: string | null) => Promise<string | null>;
  send: (to: string, template: WaTemplateKey, values: string[]) => Promise<WaSendResult>;
  finish: (id: string, result: WaSendResult) => Promise<void>;
};

export type NotifyInput = { userId: string; template: WaTemplateKey; values: Record<string, string>; dedupeKey?: string };

export async function runNotify(input: NotifyInput, deps: NotifyDeps): Promise<NotifyResult> {
  try {
    if (!deps.configured()) return { sent: false, reason: "NOT_CONFIGURED" };
    if ((await deps.choice(input.userId)) !== true) return { sent: false, reason: "NO_CONSENT" };
    const ordered = templateValues(input.template, input.values);
    if (!ordered) return { sent: false, reason: "MISSING_VALUE" };
    const contact = await deps.phone(input.userId);
    const to = toWhatsAppNumber(contact?.countryCode, contact?.phone);
    if (!to) return { sent: false, reason: "NO_NUMBER" };
    const id = await deps.claim(input.userId, input.template, input.dedupeKey ?? null);
    if (!id) return { sent: false, reason: "ALREADY_SENT" };
    const result = await deps.send(to, input.template, ordered);
    await deps.finish(id, result);
    return result.ok ? { sent: true } : { sent: false, reason: "FAILED" };
  } catch (e) {
    console.warn("[whatsapp] notify failed", e instanceof Error ? e.message : String(e));
    return { sent: false, reason: "FAILED" };
  }
}
