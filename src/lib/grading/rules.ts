/** Grading photos A to D for each concern. Pure: no database. */
export const CONCERNS = [
  ["acne", "Acne"],
  ["pigmentation", "Pigmentation"],
  ["under_eye", "Under-eye"],
  ["ageing", "Wrinkles and volume"],
  ["scars", "Scars"],
] as const;
export type Concern = (typeof CONCERNS)[number][0];
/** A none, B mild, C moderate, D severe, X cannot tell from this photo. */
export const VALUES = ["A", "B", "C", "D", "X"] as const;
export type Marks = Partial<Record<Concern, (typeof VALUES)[number]>>;

export const MAX_PHOTOS = 250;
export const MAX_PATIENT_PHOTOS = 100;

export const graderName = (raw: unknown) => String(raw ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 30);

export function cleanMarks(raw: unknown): Marks {
  const out: Marks = {};
  const given = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  for (const [key] of CONCERNS) {
    const v = VALUES.find((x) => x === given[key]);
    if (v) out[key] = v;
  }
  return out;
}

/** "ageing-B.jpeg" and "acne.png" are the grading charts, not photos to grade. */
export const referenceKey = (name: string) =>
  /^(acne|under_eye|(?:pigmentation|ageing|scars)-[A-D])\.(?:png|jpe?g)$/i.exec(name)?.[1] ?? null;

const cell = (v: unknown) => {
  const s = String(v ?? "");
  return `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
};
export const toCsv = (header: string[], lines: unknown[][]) => [header, ...lines].map((l) => l.map(cell).join(",")).join("\n") + "\n";
