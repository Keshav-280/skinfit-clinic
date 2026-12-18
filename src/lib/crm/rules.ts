/**
 * Pure rules for the clinic CRM sync API (no database, so they can be tested).
 * The CRM keeps each record (client, appointment, invoice...) as a JSON document in one table.
 */

export const CRM_COLLECTIONS = [
  "settings",
  "staff",
  "rooms",
  "clients",
  "leads",
  "appointments",
  "visits",
  "invoices",
  "payments",
  "procedures",
  "products",
  "stock",
  "vendors",
  "purchases",
  "prescriptions",
  "packages",
  "clientPackages",
] as const;

export type CrmCollection = (typeof CRM_COLLECTIONS)[number];

export const CRM_COUNTERS = ["client", "invoice", "purchase"] as const;
export type CrmCounter = (typeof CRM_COUNTERS)[number];

export const MAX_OPS_PER_REQUEST = 300;
export const MAX_RECORD_BYTES = 600_000;

export type CrmOp =
  | { c: CrmCollection; id: string; op: "put"; data: Record<string, unknown>; baseVersion: number }
  | { c: CrmCollection; id: string; op: "del"; baseVersion: number };

export function isCollection(value: unknown): value is CrmCollection {
  return typeof value === "string" && (CRM_COLLECTIONS as readonly string[]).includes(value);
}

export function isCounter(value: unknown): value is CrmCounter {
  return typeof value === "string" && (CRM_COUNTERS as readonly string[]).includes(value);
}

const ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const nonEmpty = (v: unknown) => typeof v === "string" && v.trim().length > 0;

export type ParsedOps = { ok: true; ops: CrmOp[] } | { ok: false; error: string };

/** Checks the shape of a save request. Does not know what is already in the database. */
export function parseOps(body: unknown): ParsedOps {
  if (!isPlainObject(body) || !Array.isArray(body.ops)) return { ok: false, error: "ops must be a list" };
  if (body.ops.length > MAX_OPS_PER_REQUEST) return { ok: false, error: "too many changes in one request" };
  const ops: CrmOp[] = [];
  for (const raw of body.ops) {
    if (!isPlainObject(raw)) return { ok: false, error: "bad change" };
    const { c, id, op } = raw;
    if (!isCollection(c)) return { ok: false, error: "unknown collection" };
    if (typeof id !== "string" || !ID_RE.test(id)) return { ok: false, error: "bad id" };
    const baseVersion = Number.isInteger(raw.baseVersion) && (raw.baseVersion as number) >= 0 ? (raw.baseVersion as number) : -1;
    if (baseVersion < 0) return { ok: false, error: "bad version" };
    if (c === "settings" && id !== "main") return { ok: false, error: "bad settings id" };
    if (op === "put") {
      if (!isPlainObject(raw.data)) return { ok: false, error: "data must be an object" };
      if (raw.data.id !== undefined && raw.data.id !== id) return { ok: false, error: "id does not match" };
      if (JSON.stringify(raw.data).length > MAX_RECORD_BYTES) return { ok: false, error: "record too large" };
      ops.push({ c, id, op: "put", data: raw.data, baseVersion });
    } else if (op === "del") {
      ops.push({ c, id, op: "del", baseVersion });
    } else return { ok: false, error: "unknown operation" };
  }
  return { ok: true, ops };
}

/**
 * Rules for a record that does not exist yet.
 * A new client or lead needs a first name. A last name is welcome but not required.
 */
export function newRecordProblem(c: CrmCollection, data: Record<string, unknown>): string | null {
  if (c === "clients") {
    if (!nonEmpty(data.firstName)) return "A client needs a first name.";
  }
  if (c === "leads") {
    if (!nonEmpty(data.firstName)) return "A lead needs a first name.";
  }
  return null;
}

/** A lead moved to "came" must point at a real client; done in the app, here only a light guard. */
export function isLiveOps(ops: CrmOp[]): boolean {
  return ops.length > 0;
}

/** Same-site check for POST requests (the session cookie is sent automatically by the browser). */
export function isSameSite(origin: string | null, host: string | null): boolean {
  if (!origin) return true; // non-browser callers and same-origin GETs
  if (!host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

/** Host name the CRM is served on. */
export const CRM_HOST = "crm.skinfitwellness.in";

export function isCrmHost(hostHeader: string | null | undefined): boolean {
  return (hostHeader ?? "").split(":")[0].trim().toLowerCase() === CRM_HOST;
}

/* ================= smart search: what the question means ================= */

export const ASK_FACETS = [
  "procedures", "paid", "pending", "billed", "payment", "visits", "last", "next", "appointments", "consultations",
  "products", "packages", "phone", "email", "address", "invoices", "doctor", "revenue", "leads", "stock", "people",
] as const;
export const ASK_PERIODS = ["today", "tomorrow", "yesterday", "week", "lastweek", "month", "lastmonth", "year", "all"] as const;
export const ASK_LANGS = ["en", "hl", "hi"] as const; // English, Hinglish (Roman), Hindi (Devanagari)

export type Understanding = {
  raw: string;
  lang: (typeof ASK_LANGS)[number];
  facets: string[];
  period: string | null;
  pronoun: boolean;
  phone: string;
  nameTokens: string[];
  list: boolean;
  isCommand: boolean;
  source: "ai";
};

/** Cleans what the language model returned. Anything unexpected is dropped, so the model can never steer the screen. */
export function normalizeUnderstanding(raw: unknown, original: string): Understanding | null {
  if (!isPlainObject(raw)) return null;
  const facets = Array.isArray(raw.facets)
    ? [...new Set(raw.facets.filter((f): f is string => typeof f === "string" && (ASK_FACETS as readonly string[]).includes(f)))]
    : [];
  const period = typeof raw.period === "string" && (ASK_PERIODS as readonly string[]).includes(raw.period) ? raw.period : null;
  const lang = typeof raw.reply_lang === "string" && (ASK_LANGS as readonly string[]).includes(raw.reply_lang) ? (raw.reply_lang as Understanding["lang"]) : "en";
  const name = typeof raw.patient_name === "string" ? raw.patient_name.replace(/[^\p{L}\p{M}\s.'-]/gu, " ").trim().slice(0, 80) : "";
  const nameTokens = name ? name.toLowerCase().split(/\s+/).filter((t) => t.length >= 2).slice(0, 4) : [];
  const phoneDigits = typeof raw.phone === "string" ? raw.phone.replace(/\D/g, "") : "";
  return {
    raw: original,
    lang,
    facets,
    period,
    pronoun: raw.refers_to_current === true,
    phone: phoneDigits.length >= 6 && phoneDigits.length <= 15 ? phoneDigits : "",
    nameTokens,
    list: raw.list === true,
    isCommand: raw.is_command === true,
    source: "ai",
  };
}

export const MAX_QUESTION_CHARS = 500;
export const MAX_AUDIO_BYTES = 3_000_000;

/** Keeps a short list of recent request times per person and says whether another one is allowed. */
export function allowRequest(log: Map<string, number[]>, key: string, now: number, perMinute: number): boolean {
  const recent = (log.get(key) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= perMinute) { log.set(key, recent); return false; }
  recent.push(now); log.set(key, recent);
  return true;
}

/* ================= commands: add / book / move / cancel / invoice / payment ================= */

export const CMD_INTENTS = [
  "add_client", "add_lead", "add_person", "book", "reschedule", "cancel_appt", "set_status", "create_invoice", "record_payment",
] as const;
export const CMD_STATUSES = ["check-in", "engaged", "check-out", "no-show", "cancelled"] as const;
export const CMD_METHODS = ["UPI", "Card", "Cash", "Cheque", "Online", "Other"] as const;
export const APPT_TYPES = ["Consultation", "Procedure", "Counselling"] as const;
export const ITEM_KINDS = ["Consultation", "Procedure", "Product", "Package", "Other"] as const;

export type CommandItem = { kind: string; name: string; qty: number; rate: number };
export type Command = {
  intent: string;
  lang: (typeof ASK_LANGS)[number];
  name: string;
  phone: string;
  email: string;
  gender: string;
  kind: string;
  appt_type: string;
  appt_for: string;
  doctor: string;
  date: string;
  time: string;
  duration: number;
  status: string;
  items: CommandItem[];
  discount: { type: "percent" | "amount"; value: number } | null;
  amount: number;
  full: boolean;
  method: string;
  invoice_no: string;
  answer: string;
  abort: boolean;
  isQuestion: boolean;
  source: "ai";
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");
const oneOf = (v: unknown, list: readonly string[]) => (typeof v === "string" && list.includes(v) ? v : "");
const posNum = (v: unknown, max: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v) : NaN;
  return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 100) / 100 : 0;
};

/** Cleans what the language model returned for a command. Anything unexpected is dropped. */
export function normalizeCommand(raw: unknown): Command | null {
  if (!isPlainObject(raw)) return null;
  const realDay = (d: string) => { const t = Date.parse(d + "T00:00:00Z"); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d; };
  const date = typeof raw.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) && realDay(raw.date) ? raw.date : "";
  const time = typeof raw.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time) ? raw.time : "";
  const phoneDigits = typeof raw.phone === "string" ? raw.phone.replace(/\D/g, "") : "";
  const items: CommandItem[] = Array.isArray(raw.items)
    ? raw.items.filter(isPlainObject).slice(0, 8).map((it) => ({
        kind: oneOf(it.kind, ITEM_KINDS) || "Other",
        name: str(it.name, 80),
        qty: Math.max(1, Math.min(99, Math.round(posNum(it.qty, 99)) || 1)),
        rate: posNum(it.rate, 10_000_000),
      })).filter((it) => it.name)
    : [];
  const d = isPlainObject(raw.discount) ? raw.discount : null;
  const discount = d && (d.type === "percent" || d.type === "amount") && posNum(d.value, 10_000_000) ? { type: d.type as "percent" | "amount", value: posNum(d.value, d.type === "percent" ? 100 : 10_000_000) } : null;
  const duration = Math.round(posNum(raw.duration, 480));
  return {
    intent: oneOf(raw.intent, CMD_INTENTS),
    lang: (oneOf(raw.reply_lang, ASK_LANGS) || "en") as Command["lang"],
    name: str(raw.name, 80).replace(/[^\p{L}\p{M}\s.'-]/gu, " ").replace(/\s+/g, " ").trim(),
    phone: phoneDigits.length >= 10 && phoneDigits.length <= 13 ? phoneDigits.slice(-10) : "",
    email: typeof raw.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.email.trim()) ? raw.email.trim().toLowerCase().slice(0, 120) : "",
    gender: oneOf(raw.gender, ["Female", "Male", "Other"]),
    kind: oneOf(raw.kind, ["client", "lead"]),
    appt_type: oneOf(raw.appt_type, APPT_TYPES),
    appt_for: str(raw.appt_for, 80),
    doctor: str(raw.doctor, 60),
    date,
    time,
    duration: duration >= 5 ? duration : 0,
    status: oneOf(raw.status, CMD_STATUSES),
    items,
    discount,
    amount: posNum(raw.amount, 10_000_000),
    full: raw.full === true,
    method: oneOf(raw.method, CMD_METHODS),
    invoice_no: str(raw.invoice_no, 30).replace(/[^0-9A-Za-z/-]/g, ""),
    answer: oneOf(raw.answer, ["yes", "no"]),
    abort: raw.abort === true,
    isQuestion: raw.is_question === true,
    source: "ai",
  };
}

export const MAX_COMMAND_CONTEXT_NAMES = 150;
