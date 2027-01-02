import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/src/db";
import { areaGrades, type AreaGrades, type AreaModel, type CropNumbers } from "@/src/lib/aiGrade/area";
import { instantGrades, modelOnly, modelScore, spreadCuts, worstGap, type Fitted, type Scores } from "@/src/lib/aiGrade/instant";
import { AI_RULES, agreement, readAnswer } from "@/src/lib/aiGrade/rules";
import { getFaceAnalysisServiceSecret } from "@/src/lib/faceAnalysisEnv";
import { runFaceAnalysisService } from "@/src/lib/faceAnalysisInference";
import { image as gradingImage, saveMarks, state as gradingState } from "@/src/lib/grading/store";
import { cleanMarks, graderName, type Marks } from "@/src/lib/grading/rules";
import { getStorage } from "@/src/lib/infra";
import { storageRelativePathFromRef } from "@/src/lib/publicFileUrl";
import { ensureScanReviewSchema } from "@/src/lib/scanReview/hold";
import { bufferToPreviewJpegBuffer } from "@/src/lib/scanImagePreview";
import { firstLookGlance, isFirstLookText } from "@/src/lib/scanReview/firstLookRules";

/**
 * Trial of A to D grading by a vision AI, on app scans and on the photo set collected for grading.
 * Nothing here is shown to patients or changes a scan, a review or a score. Keys: "r:" and "s:" are
 * scans, "g:" is a photo of the grading set.
 */
type Row = Record<string, unknown>;
const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS ai_grades (key text PRIMARY KEY, name text NOT NULL, captured_at timestamptz NOT NULL, status text NOT NULL,
    marks jsonb, note text NOT NULL DEFAULT '', model text NOT NULL DEFAULT '', error text NOT NULL DEFAULT '', tokens integer NOT NULL DEFAULT 0,
    staff jsonb, staff_by text NOT NULL DEFAULT '', updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS ai_grade_settings (key text PRIMARY KEY, value text NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS grade_area_model (id serial PRIMARY KEY, model jsonb NOT NULL, trained_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS grade_area_scores (key text PRIMARY KEY, model_id integer NOT NULL, grades jsonb NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS grade_model_scores (photo_id text PRIMARY KEY, scores jsonb NOT NULL, scored_at timestamptz NOT NULL DEFAULT now())`,
];
let ready: Promise<void> | null = null;
function ensure(): Promise<void> {
  return (ready ??= (async () => {
    await ensureScanReviewSchema(db);
    for (const s of STATEMENTS) await db.execute(sql.raw(s));
  })().catch((e) => {
    ready = null;
    throw e;
  }));
}
async function rows(query: ReturnType<typeof sql>): Promise<Row[]> {
  await ensure();
  return ((await db.execute(query)).rows ?? []) as Row[];
}

/* every scan, whether it is still waiting for review or already published */
const SCANS = sql`(
  SELECT 'r:' || r.id AS key, r.user_id, r.captured_at AS at, r.package -> 'scanValues' -> 'faceCaptureImages' AS captures, r.package -> 'scanValues' ->> 'imageUrl' AS image
  FROM scan_reviews r WHERE r.package IS NOT NULL
  UNION ALL
  SELECT 's:' || s.id, s.user_id, s.created_at, s.face_capture_images, s.image_url
  FROM scans s WHERE NOT EXISTS (SELECT 1 FROM scan_reviews r WHERE r.scan_id = s.id)
) x`;

async function scan(key: string): Promise<Row | undefined> {
  const [r] = await rows(sql`SELECT x.key, x.at, x.captures, x.image, u.name FROM ${SCANS} JOIN users u ON u.id = x.user_id WHERE x.key = ${key}`);
  return r;
}

const refsOf = (r: Row): string[] => {
  const captures = Array.isArray(r.captures) ? (r.captures as Array<{ imageUrl?: string; dataUri?: string }>) : [];
  const refs = captures.map((c) => c.imageUrl || c.dataUri || "").filter(Boolean);
  return (refs.length ? refs : [String(r.image ?? "")].filter(Boolean)).slice(0, 3);
};

async function bytes(ref: string, maxEdge: number): Promise<Buffer | null> {
  try {
    const inline = /^data:image\/[a-z+]+;base64,(.+)$/i.exec(ref);
    const path = inline ? null : storageRelativePathFromRef(ref);
    if (!inline && !path) return null;
    const raw = inline ? Buffer.from(inline[1], "base64") : await getStorage().read(path as string);
    return await bufferToPreviewJpegBuffer(raw, { maxEdge, quality: 84 });
  } catch {
    return null;
  }
}

export async function scanPhoto(key: string): Promise<Buffer | null> {
  if (key.startsWith("g:")) return gradingImage(key.slice(2), false);
  const r = await scan(key);
  const ref = r ? refsOf(r)[0] : undefined;
  return ref ? bytes(ref, 1000) : null;
}

/* what to grade for one key: its photos, a name to show and when it was taken */
async function subject(key: string): Promise<{ name: string; at: string; photos: () => Promise<Buffer[]> } | null> {
  if (key.startsWith("g:")) {
    const data = await gradingImage(key.slice(2), false);
    return data ? { name: "Photo " + key.slice(2, 8), at: new Date().toISOString(), photos: async () => [data] } : null;
  }
  const r = await scan(key);
  if (!r) return null;
  return {
    name: String(r.name ?? ""),
    at: new Date(String(r.at)).toISOString(),
    photos: async () => (await Promise.all(refsOf(r).map((ref) => bytes(ref, 1600)))).filter((p): p is Buffer => p !== null),
  };
}

const picture = (data: Buffer, detail: "low" | "high") => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + data.toString("base64"), detail } });

async function askModel(photos: Buffer[]) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error("The OpenAI key is not set on the server.");
  const model = process.env.OPENAI_REVIEW_MODEL?.trim() || "gpt-5.4";
  const content: unknown[] = [{ type: "text", text: "Grading charts and examples first, then the photos to grade." }];
  for (const chart of (await gradingState("visionai")).charts) {
    const data = await gradingImage(chart, true);
    if (data) content.push({ type: "text", text: "Reference: " + chart }, picture(data, "low"));
  }
  content.push({ type: "text", text: "THE PHOTOS TO GRADE:" }, ...photos.map((p) => picture(p, "high")));
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, response_format: { type: "json_object" }, messages: [{ role: "system", content: AI_RULES }, { role: "user", content }] }),
    signal: AbortSignal.timeout(120_000),
  });
  const body = (await res.json().catch(() => ({}))) as { choices?: Array<{ message?: { content?: string } }>; usage?: { total_tokens?: number }; error?: { message?: string } };
  if (!res.ok) throw new Error(body.error?.message || "OpenAI answered " + res.status);
  const answer = readAnswer(JSON.parse(body.choices?.[0]?.message?.content ?? "{}"));
  if (!answer) throw new Error("The answer had no grades.");
  return { ...answer, model, tokens: body.usage?.total_tokens ?? 0 };
}

/** Grades one scan or photo. It is claimed first, so two servers never pay for the same one. */
export async function gradeScan(key: string): Promise<boolean> {
  const item = await subject(key);
  if (!item) return false;
  const claim = await rows(sql`INSERT INTO ai_grades (key, name, captured_at, status) VALUES (${key}, ${item.name}, ${item.at}::timestamptz, 'working')
    ON CONFLICT (key) DO UPDATE SET status = 'working', error = '', updated_at = now()
    WHERE ai_grades.status = 'failed' OR (ai_grades.status = 'working' AND ai_grades.updated_at < now() - interval '10 minutes')
    RETURNING key`);
  if (!claim.length) return false;
  try {
    const photos = await item.photos();
    if (!photos.length) throw new Error("The photos could not be read.");
    const a = await askModel(photos);
    await rows(sql`UPDATE ai_grades SET status = 'done', marks = ${JSON.stringify(a.marks)}::jsonb, note = ${a.note}, model = ${a.model}, tokens = ${a.tokens}, updated_at = now() WHERE key = ${key}`);
    return true;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[ai grade]", message);
    await rows(sql`UPDATE ai_grades SET status = 'failed', error = ${message.slice(0, 200)}, updated_at = now() WHERE key = ${key}`);
    return false;
  }
}

async function setting(key: "auto_since" | "set_on"): Promise<string> {
  const [r] = await rows(sql`SELECT value FROM ai_grade_settings WHERE key = ${key}`);
  return r ? String(r.value) : "";
}
async function setSetting(key: "auto_since" | "set_on", value: string): Promise<void> {
  await rows(sql`INSERT INTO ai_grade_settings (key, value) VALUES (${key}, ${value}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`);
}

/** "Grade new scans": only scans taken after it was switched on, never the old ones by surprise. */
export const setAuto = (on: boolean) => setSetting("auto_since", on ? new Date().toISOString() : "");

/** Grade the whole photo set, a few at a time, until none is left. Failed ones are tried again when pressed again. */
export async function setPhotoSet(on: boolean): Promise<void> {
  await gradingState("visionai"); // makes sure the grading tables exist
  if (on) await rows(sql`DELETE FROM ai_grades WHERE status = 'failed' AND key LIKE 'g:%'`);
  await setSetting("set_on", on ? "1" : "");
}

const BATCH = 9, AT_ONCE = 3;
let sweeping = false;
/** Run every minute by the web server. */
export async function sweep(): Promise<number> {
  if (sweeping) return 0;
  sweeping = true;
  try {
    let done = 0;
    const since = await setting("auto_since");
    if (since) {
      const due = await rows(sql`SELECT x.key FROM ${SCANS} WHERE x.at > ${since}::timestamptz AND NOT EXISTS (SELECT 1 FROM ai_grades g WHERE g.key = x.key) ORDER BY x.at LIMIT 3`);
      for (const d of due) if (await gradeScan(String(d.key))) done++;
    }
    if (await setting("set_on")) {
      await gradingState("visionai");
      const due = await rows(sql`SELECT 'g:' || p.id AS key FROM grade_photos p WHERE NOT EXISTS (SELECT 1 FROM ai_grades g WHERE g.key = 'g:' || p.id) ORDER BY p.id LIMIT ${BATCH}`);
      let good = 0;
      for (let i = 0; i < due.length; i += AT_ONCE) {
        const results = await Promise.all(due.slice(i, i + AT_ONCE).map((d) => gradeScan(String(d.key))));
        good += results.filter(Boolean).length;
        // nothing works (no key, no credit): stop before every photo is marked failed
        if (!results.some(Boolean)) break;
      }
      done += good;
      if (!due.length || !good) await setSetting("set_on", "");
    }
    return done;
  } finally {
    sweeping = false;
  }
}

/** The newest scans without a grade, or whose grading failed. */
export async function ungraded(limit: number): Promise<string[]> {
  const found = await rows(sql`SELECT x.key FROM ${SCANS} WHERE NOT EXISTS (SELECT 1 FROM ai_grades g WHERE g.key = x.key AND g.status <> 'failed') ORDER BY x.at DESC LIMIT ${limit}`);
  return found.map((r) => String(r.key));
}

const PAGE = 20;
/** One screen of one list: the photo set or the scans, still to review or already reviewed. */
export async function overview(view: "set" | "scans", reviewed: boolean) {
  const charts = (await gradingState("visionai")).charts.length;
  const mine = view === "set" ? sql`key LIKE 'g:%'` : sql`key NOT LIKE 'g:%'`;
  const which = reviewed ? sql`staff IS NOT NULL` : sql`staff IS NULL`;
  const [list, all, totals, since, setOn] = await Promise.all([
    rows(sql`SELECT key, name, captured_at, status, marks, note, error, staff, staff_by FROM ai_grades WHERE ${mine} AND ${which}
      ORDER BY (status = 'done') DESC, updated_at DESC, key LIMIT ${PAGE}`),
    rows(sql`SELECT status, marks, staff, tokens FROM ai_grades WHERE ${mine}`),
    rows(sql`SELECT count(*)::int AS n FROM grade_photos`),
    setting("auto_since"),
    setting("set_on"),
  ]);
  const done = all.filter((r) => r.status === "done");
  return {
    view,
    auto: since !== "",
    setOn: setOn !== "",
    charts,
    photos: Number(totals[0]?.n ?? 0),
    graded: done.length,
    failed: all.filter((r) => r.status === "failed").length,
    reviewed: done.filter((r) => r.staff).length,
    tokens: all.reduce((n, r) => n + Number(r.tokens ?? 0), 0),
    agreement: agreement(done.filter((r) => r.staff).map((r) => ({ marks: cleanMarks(r.marks), staff: cleanMarks(r.staff) }))),
    items: list.map((r) => ({
      key: String(r.key), name: String(r.name), at: new Date(String(r.captured_at)).toISOString(), status: String(r.status),
      marks: cleanMarks(r.marks), staff: cleanMarks(r.staff), staffBy: String(r.staff_by), note: String(r.note), error: String(r.error),
    })),
  };
}

export async function saveStaff(key: string, marks: Marks, by: string): Promise<boolean> {
  const saved = (await rows(sql`UPDATE ai_grades SET staff = ${JSON.stringify(marks)}::jsonb, staff_by = ${by} WHERE key = ${key} RETURNING key`)).length > 0;
  // also into the grading download, under its own name: a grade given after seeing the AI's is not the same as
  // one given without it, and must not overwrite what was entered on the grading page
  if (saved && key.startsWith("g:")) await saveMarks(graderName((by || "staff") + " ai review"), key.slice(2), marks);
  return saved;
}

/* ---- instant grade: our own model and the patient's answers, no outside AI ---- */

/** The hand grades of whoever graded the most photos, with the model's scores for the same photos. */
async function handGraded(): Promise<Array<{ id: string; staff: Marks; scores: Scores }>> {
  await gradingState("visionai"); // makes sure the grading tables exist
  const found = await rows(sql`SELECT m.photo_id, m.marks, s.scores FROM grade_marks m JOIN grade_model_scores s ON s.photo_id = m.photo_id
    WHERE m.grader = (SELECT grader FROM grade_marks WHERE grader <> 'visionai' AND grader NOT LIKE '%aireview' GROUP BY grader ORDER BY count(*) DESC LIMIT 1)`);
  return found.map((r) => ({ id: String(r.photo_id), staff: cleanMarks(r.marks), scores: r.scores as Scores }));
}

function cutsFrom(graded: Array<{ staff: Marks; scores: Scores }>): Fitted {
  const out: Fitted = {};
  for (const key of ["acne", "pigmentation", "ageing"] as const) {
    const items = graded
      .map((g) => ({ score: modelScore[key](g.scores), grade: "ABCD".indexOf(g.staff[key] ?? "-") }))
      .filter((i): i is { score: number; grade: number } => i.score !== null && i.grade >= 0);
    // too few grades would give cut-offs that mean nothing
    if (items.length >= 30) out[key] = spreadCuts(items);
  }
  return out;
}

/* the model's scores for a scan's front photo, asked once and then kept */
async function scanScores(key: string, ref: string): Promise<Scores | null> {
  const [kept] = await rows(sql`SELECT scores FROM grade_model_scores WHERE photo_id = ${key}`);
  if (kept) return kept.scores as Scores;
  const baseUrl = process.env.FACE_ANALYSIS_SERVICE_URL?.trim();
  const photo = baseUrl ? await bytes(ref, 1600) : null;
  if (!baseUrl || !photo) return null;
  try {
    const file = new File([new Uint8Array(photo)], "front.jpg", { type: "image/jpeg" });
    const { modelFeatureScores } = await runFaceAnalysisService(file, { baseUrl, apiKey: getFaceAnalysisServiceSecret() });
    await rows(sql`INSERT INTO grade_model_scores (photo_id, scores) VALUES (${key}, ${JSON.stringify(modelFeatureScores)}::jsonb) ON CONFLICT (photo_id) DO NOTHING`);
    return modelFeatureScores;
  } catch (e) {
    console.error("[instant grade]", e instanceof Error ? e.message : e);
    return null;
  }
}

/* the newest trained layers for the face areas, if any have been saved */
async function areaModel(): Promise<{ id: number; model: AreaModel } | null> {
  const [r] = await rows(sql`SELECT id, model FROM grade_area_model ORDER BY id DESC LIMIT 1`);
  return r ? { id: Number(r.id), model: r.model as AreaModel } : null;
}

async function post(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(url, { method: "POST", signal: AbortSignal.timeout(180_000), ...init });
  if (!res.ok) throw new Error(url + " answered " + res.status);
  return (await res.json()) as Record<string, unknown>;
}

/* cut the face areas out, have the model read them, apply our layers. Kept per scan and per training. */
async function gradeAreas(key: string, trained: { id: number; model: AreaModel }): Promise<void> {
  const finder = process.env.ACNE_DETECTOR_SERVICE_URL?.trim().replace(/\/$/, ""), reader = process.env.FACE_ANALYSIS_SERVICE_URL?.trim().replace(/\/$/, "");
  const r = await scan(key);
  const ref = r ? refsOf(r)[0] : undefined;
  const photo = ref ? await bytes(ref, 1600) : null;
  if (!finder || !reader || !photo) return;
  const form = new FormData();
  form.append("file", new File([new Uint8Array(photo)], "front.jpg", { type: "image/jpeg" }));
  const finderKey = process.env.ACNE_DETECTOR_API_KEY?.trim(), readerKey = getFaceAnalysisServiceSecret();
  const found = await post(finder + "/face_areas", { body: form, headers: finderKey ? { "X-API-Key": finderKey } : {} });
  // without a face found the areas would be guesswork, so the simpler rules stay
  const read = found.face_found
    ? await post(reader + "/area_features", { body: JSON.stringify({ crops: found.crops }), headers: { "Content-Type": "application/json", ...(readerKey ? { "X-API-Key": readerKey } : {}) } })
    : null;
  const grades = read ? areaGrades(read.features as CropNumbers, trained.model) : {};
  await rows(sql`INSERT INTO grade_area_scores (key, model_id, grades) VALUES (${key}, ${trained.id}, ${JSON.stringify(grades)}::jsonb)
    ON CONFLICT (key) DO UPDATE SET model_id = EXCLUDED.model_id, grades = EXCLUDED.grades`);
}

let reading = false;
/* scans already tried since the server started, so a photo the model cannot read is not waited for again and again */
const tried = new Set<string>();
/** Run after the page has answered: one scan at a time, as each can take minutes on this server. */
export async function readPending(keys: string[]): Promise<void> {
  if (reading) return;
  reading = true;
  try {
    const trained = await areaModel();
    for (const key of keys) {
      const r = await scan(key);
      const ref = r ? refsOf(r)[0] : undefined;
      if (ref) await scanScores(key, ref);
      if (trained) {
        const [done] = await rows(sql`SELECT 1 AS x FROM grade_area_scores WHERE key = ${key} AND model_id = ${trained.id}`);
        if (!done) await gradeAreas(key, trained).catch((e) => console.error("[instant grade]", key, e instanceof Error ? e.message : e));
      }
      tried.add(key);
    }
  } finally {
    reading = false;
  }
}

const RECENT = 10;
/** The instant grade of the newest app scans, and how the same rules compare on the hand-graded photos. */
export async function instantOverview() {
  const graded = await handGraded();
  const fitted = cutsFrom(graded);
  const found = await rows(sql`SELECT x.key, x.at, x.captures, x.image, u.name, u.age, u.concerns, u.concern_severity
    FROM ${SCANS} JOIN users u ON u.id = x.user_id WHERE u.role = 'patient' ORDER BY x.at DESC LIMIT ${RECENT}`);
  const trained = await areaModel();
  const kept = trained ? await rows(sql`SELECT key, grades FROM grade_area_scores WHERE model_id = ${trained.id}`) : [];
  const areaByKey = new Map(kept.map((k) => [String(k.key), k.grades as AreaGrades]));
  const unseen = trained?.model.unseen ?? {};
  // the At a glance text the patient saw on their first look, where the scan has one
  const looks = await rows(sql`SELECT 'r:' || id AS key, first_look FROM scan_reviews WHERE first_look IS NOT NULL`);
  const glanceByKey = new Map(looks.map((l) => [String(l.key), isFirstLookText(l.first_look) ? firstLookGlance(l.first_look) : null]));
  // only what is already worked out: the model is far too slow to run while the page waits
  const read = await rows(sql`SELECT photo_id, scores FROM grade_model_scores WHERE photo_id LIKE 'r:%' OR photo_id LIKE 's:%'`);
  const scoresByKey = new Map(read.map((k) => [String(k.photo_id), k.scores as Scores]));
  const items = [];
  for (const r of found) {
    const scores = scoresByKey.get(String(r.key)) ?? null;
    const profile = {
      age: r.age === null ? null : Number(r.age),
      concerns: Array.isArray(r.concerns) ? (r.concerns as string[]) : [],
      severity: r.concern_severity ? String(r.concern_severity) : null,
    };
    const area = areaByKey.get(String(r.key));
    items.push({ key: String(r.key), name: String(r.name ?? ""), at: new Date(String(r.at)).toISOString(), modelRead: scores !== null, pending: !tried.has(String(r.key)) && (scores === null || (Boolean(trained) && !area)), glance: glanceByKey.get(String(r.key)) ?? null, ...profile, ...instantGrades(scores ?? {}, fitted, profile, area) });
  }
  // the graded photos have no age or answers, so this is the weakest form of the rules
  return {
    view: "instant" as const,
    fitted: Object.keys(fitted),
    areas: Object.keys(trained?.model.concerns ?? {}).length,
    agreement: agreement(graded.map((g) => ({ marks: instantGrades(g.scores, fitted, {}, unseen[g.id]).marks, staff: g.staff }))),
    items,
  };
}

const COMPARE_PAGE = 20;
/** Each hand-graded photo with the model's grade and the grade a patient would be shown, side by side. */
export async function compareOverview(page: number, gapsOnly: boolean) {
  const graded = await handGraded();
  const fitted = cutsFrom(graded), model = modelOnly(graded);
  // app patients' photos have an age and answers; the uploaded ones do not
  const found = await rows(sql`SELECT p.id, m.marks, c.scores, u.age, u.concerns, u.concern_severity FROM grade_photos p
    JOIN grade_marks m ON m.photo_id = p.id
    JOIN grade_model_scores c ON c.photo_id = p.id
    LEFT JOIN scans s ON p.origin = 'scan ' || s.id::text
    LEFT JOIN users u ON u.id = s.user_id
    WHERE m.grader = (SELECT grader FROM grade_marks WHERE grader <> 'visionai' AND grader NOT LIKE '%aireview' GROUP BY grader ORDER BY count(*) DESC LIMIT 1)
    ORDER BY p.id`);
  const unseen = (await areaModel())?.model.unseen ?? {};
  const all = found.map((r) => {
    const yours = cleanMarks(r.marks);
    const profile = {
      age: r.age === null ? null : Number(r.age),
      concerns: Array.isArray(r.concerns) ? (r.concerns as string[]) : [],
      severity: r.concern_severity ? String(r.concern_severity) : null,
    };
    // for the graded photos, the area grades from layers that had not seen that person
    const shown = instantGrades(r.scores as Scores, fitted, profile, unseen[String(r.id)]).marks;
    return { key: "g:" + String(r.id), yours, model: model(r.scores as Scores), shown, gap: worstGap(yours, shown) };
  });
  const list = gapsOnly ? all.filter((i) => i.gap >= 2) : all;
  const pages = Math.max(1, Math.ceil(list.length / COMPARE_PAGE));
  const at = Math.min(Math.max(0, page), pages - 1);
  return {
    view: "compare" as const,
    total: all.length,
    far: all.filter((i) => i.gap >= 2).length,
    page: at,
    pages,
    gapsOnly,
    agreement: agreement(all.map((i) => ({ marks: i.shown, staff: i.yours }))),
    items: list.slice(at * COMPARE_PAGE, (at + 1) * COMPARE_PAGE),
  };
}

/* ---- the first look: grades for a scan that is still waiting for the clinic ---- */

const preparing = new Set<string>();

async function prepare(key: string): Promise<void> {
  if (preparing.has(key)) return;
  preparing.add(key);
  try {
    const r = await scan(key);
    const ref = r ? refsOf(r)[0] : undefined;
    if (!ref) return;
    await scanScores(key, ref);
    const trained = await areaModel();
    if (!trained) return;
    await gradeAreas(key, trained).catch(async (e) => {
      console.error("[first grades]", e instanceof Error ? e.message : e);
      // keep an empty result, so the patient gets the simpler grades instead of waiting for ever
      await rows(sql`INSERT INTO grade_area_scores (key, model_id, grades) VALUES (${key}, ${trained.id}, '{}'::jsonb)
        ON CONFLICT (key) DO UPDATE SET model_id = EXCLUDED.model_id, grades = EXCLUDED.grades`);
    });
  } finally {
    preparing.delete(key);
  }
}

/** Grades for one waiting scan. Null while they are being worked out; `work` then does it. */
export async function firstGrades(reviewId: string, userId: string): Promise<{ marks: Marks | null; work?: () => Promise<void> }> {
  const key = "r:" + reviewId;
  const trained = await areaModel();
  const [kept] = await rows(sql`SELECT scores FROM grade_model_scores WHERE photo_id = ${key}`);
  const [area] = trained ? await rows(sql`SELECT grades FROM grade_area_scores WHERE key = ${key} AND model_id = ${trained.id}`) : [];
  // the area step is tried even if the model's own scores could not be read
  if (trained ? !area : !kept) return { marks: null, work: () => prepare(key) };
  const [u] = await rows(sql`SELECT age, concerns, concern_severity FROM users WHERE id = ${userId}`);
  const profile = {
    age: u?.age === null || u?.age === undefined ? null : Number(u.age),
    concerns: Array.isArray(u?.concerns) ? (u.concerns as string[]) : [],
    severity: u?.concern_severity ? String(u.concern_severity) : null,
  };
  return { marks: instantGrades((kept?.scores ?? {}) as Scores, cutsFrom(await handGraded()), profile, (area?.grades ?? {}) as AreaGrades).marks };
}
