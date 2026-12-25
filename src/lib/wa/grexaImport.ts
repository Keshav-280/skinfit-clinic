/** Turns the saved Grexa export into our leads and messages. Pure, so it can be tested. */
import { LEAD_STAGES } from "@/src/lib/wa/core";
import type { ImportLead, ImportMessage } from "@/src/lib/wa/store";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (typeof v === "object" && v !== null ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const digits = (v: unknown) => str(v).replace(/\D/g, "");
const time = (...v: unknown[]) => {
  for (const x of v) {
    const t = new Date(str(x));
    if (str(x) && t.getUTCFullYear() > 2000 && !Number.isNaN(t.getTime())) return t.toISOString();
  }
  return "";
};

const SOURCES: Record<string, string> = { meta_ads: "Instagram ad", requested_call_back: "WhatsApp callback", ai_chat_agent: "WhatsApp" };

export function grexaLead(row: unknown, stage: string): ImportLead | null {
  const r = obj(row), c = obj(r.customer), ld = obj(c.ld);
  const phone = digits(c.phone).slice(-10);
  if (phone.length !== 10) return null;
  const src = str(ld.src);
  return {
    phone, name: str(c.name).slice(0, 80) || "Lead " + phone.slice(-4), interest: str(obj(ld.iItem).name).slice(0, 120),
    source: SOURCES[src] ?? (src.replace(/_/g, " ").slice(0, 40) || "Grexa"),
    stage: (LEAD_STAGES as readonly string[]).includes(stage) ? stage : "open",
    aiNote: (str(ld.n) || str(r.gxLeadSource)).slice(0, 300), createdAt: time(ld.at, c.cOn) || new Date().toISOString(),
  };
}

const SENDER: Record<string, ["in" | "out", string]> = { user: ["in", "customer"], assistant: ["out", "bot"], admin: ["out", "staff"], "Campaign Agent": ["out", "bot"] };

export function grexaMessage(message: unknown, phone: string, name: string): ImportMessage | null {
  const m = obj(message), who = SENDER[str(m.role)];
  const to = digits(phone), id = str(m._id), at = time(m.sent_at, m.cOn);
  const media = str(obj(m.media).type);
  const text = [media ? `[${media}]` : "", str(m.content).trim()].filter(Boolean).join(" ").slice(0, 4000);
  if (!who || !to || !id || !at || !text) return null;
  return { phone: to, name: name.slice(0, 80), waId: "gx:" + id, dir: who[0], sender: who[1], text, at };
}
