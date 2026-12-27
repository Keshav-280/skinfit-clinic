import "server-only";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/src/db";
import { getStorage } from "@/src/lib/infra";
import { storageRelativePathFromRef } from "@/src/lib/publicFileUrl";
import { bufferToPreviewJpegBuffer } from "@/src/lib/scanImagePreview";
import { TEST_ACCOUNT_EMAILS } from "@/src/lib/usage/summary";
import { cleanMarks, CONCERNS, MAX_PATIENT_PHOTOS, MAX_PHOTOS, toCsv, type Marks } from "@/src/lib/grading/rules";

/* Its own tables. Scan photos are copied in, so grading never changes a patient's record. */
const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS grade_photos (id text PRIMARY KEY, source text NOT NULL, origin text NOT NULL, data bytea NOT NULL, added_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS grade_marks (photo_id text NOT NULL, grader text NOT NULL, marks jsonb NOT NULL, graded_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (photo_id, grader))`,
  `CREATE TABLE IF NOT EXISTS grade_charts (key text PRIMARY KEY, data bytea NOT NULL)`,
];

let ready: Promise<void> | null = null;
function ensure(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      for (const s of STATEMENTS) await db.execute(sql.raw(s));
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}
async function rows(query: ReturnType<typeof sql>): Promise<Record<string, unknown>[]> {
  await ensure();
  const res = await db.execute(query);
  return (res.rows ?? []) as Record<string, unknown>[];
}

const resize = (input: Buffer) => bufferToPreviewJpegBuffer(input, { maxEdge: 1600, quality: 84 });
const count = async (source?: string) =>
  Number((await rows(source ? sql`SELECT count(*) AS n FROM grade_photos WHERE source = ${source}` : sql`SELECT count(*) AS n FROM grade_photos`))[0].n);

/** Saves one photo. The id comes from its content, so the same photo is never added twice. */
export async function addPhoto(source: "upload" | "patient", origin: string, input: Buffer): Promise<boolean> {
  if ((await count()) >= MAX_PHOTOS) return false;
  const data = await resize(input);
  const id = createHash("sha1").update(data).digest("hex").slice(0, 12);
  return (await rows(sql`INSERT INTO grade_photos (id, source, origin, data) VALUES (${id}, ${source}, ${origin.slice(0, 120)}, ${data}) ON CONFLICT (id) DO NOTHING RETURNING id`)).length > 0;
}

export async function addChart(key: string, input: Buffer): Promise<void> {
  const data = await resize(input);
  await rows(sql`INSERT INTO grade_charts (key, data) VALUES (${key}, ${data}) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`);
}

/** Front photos of patients' app scans, newest first, at most two per patient. Testing accounts are left out. */
export async function addPatientScans(): Promise<{ added: number; total: number }> {
  let have = await count("patient"), added = 0;
  const found = await rows(sql`
    SELECT id, image FROM (
      SELECT s.id, COALESCE(s.face_capture_images -> 0 ->> 'imageUrl', s.face_capture_images -> 0 ->> 'dataUri', s.image_url) AS image,
             row_number() OVER (PARTITION BY s.user_id ORDER BY s.id DESC) AS nth
      FROM scans s JOIN users u ON u.id = s.user_id
      WHERE u.role = 'patient' AND lower(u.email) NOT IN (${sql.join(TEST_ACCOUNT_EMAILS.map((e) => sql`${e.toLowerCase()}`), sql`, `)})
    ) t WHERE nth <= 2 ORDER BY id DESC LIMIT 400`);
  for (const r of found) {
    if (have >= MAX_PATIENT_PHOTOS) break;
    const ref = String(r.image ?? "");
    try {
      const inline = /^data:image\/[a-z+]+;base64,(.+)$/i.exec(ref);
      const path = inline ? null : storageRelativePathFromRef(ref);
      if (!inline && !path) continue;
      const bytes = inline ? Buffer.from(inline[1], "base64") : await getStorage().read(path as string);
      if (await addPhoto("patient", `scan ${r.id}`, bytes)) { added++; have++; }
    } catch {
      /* a missing or unreadable photo is skipped */
    }
  }
  return { added, total: await count() };
}

/** Photo ids in a fixed mixed order, this grader's marks, and which charts exist. */
export async function state(grader: string) {
  const [photos, marks, charts] = await Promise.all([
    rows(sql`SELECT id FROM grade_photos ORDER BY id`),
    rows(sql`SELECT photo_id, marks FROM grade_marks WHERE grader = ${grader}`),
    rows(sql`SELECT key FROM grade_charts`),
  ]);
  return {
    photos: photos.map((p) => String(p.id)),
    grades: Object.fromEntries(marks.map((m) => [String(m.photo_id), m.marks as Marks])),
    charts: charts.map((c) => String(c.key)),
  };
}

export async function image(id: string, chart: boolean): Promise<Buffer | null> {
  const [r] = await rows(chart ? sql`SELECT data FROM grade_charts WHERE key = ${id}` : sql`SELECT data FROM grade_photos WHERE id = ${id}`);
  return r ? (r.data as Buffer) : null;
}

export async function saveMarks(grader: string, photoId: string, marks: Marks): Promise<boolean> {
  return (await rows(sql`INSERT INTO grade_marks (photo_id, grader, marks)
    SELECT id, ${grader}, ${JSON.stringify(marks)}::jsonb FROM grade_photos WHERE id = ${photoId}
    ON CONFLICT (photo_id, grader) DO UPDATE SET marks = EXCLUDED.marks, graded_at = now() RETURNING photo_id`)).length > 0;
}

export async function csv(): Promise<string> {
  const data = await rows(sql`SELECT m.grader, m.photo_id, p.source, p.origin, m.marks, m.graded_at FROM grade_marks m JOIN grade_photos p ON p.id = m.photo_id ORDER BY m.grader, m.photo_id`);
  return toCsv(
    ["grader", "photo_id", "source", "origin", ...CONCERNS.map(([k]) => k), "graded_at"],
    data.map((r) => {
      const marks = cleanMarks(r.marks);
      return [r.grader, r.photo_id, r.source, r.origin, ...CONCERNS.map(([k]) => marks[k] ?? ""), new Date(r.graded_at as string).toISOString()];
    })
  );
}
