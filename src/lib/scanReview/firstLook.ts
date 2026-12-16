/**
 * Web-only: loads what the patient may see about a scan that is still waiting for the clinic's
 * review (its front photo, and a short AI-written first look with no scores), and writes that first
 * look in the background. A page never waits for the AI.
 */
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { startOfDay } from "date-fns";
import { db } from "@/src/db";
import { scans, users } from "@/src/db/schema";
import { buildFaceCaptureGallery } from "@/src/lib/faceCaptureGallery";
import { patientScanImagePath } from "@/src/lib/patientScanImagePath";
import type { FaceCaptureRef } from "@/src/lib/resolveScanImageUrl";
import { scanDisplayResolvedFromRow } from "@/src/lib/resolveScanDisplayScores";
import { scanImageNextResponse } from "@/src/lib/scanImageHttpResponse";
import {
  aiReview,
  feedbackBrief,
  runVerified,
  temperatureFor,
  verifiedClient,
  writerModel,
} from "@/src/lib/aiVerified";
import { ensureScanReviewSchema } from "@/src/lib/scanReview/hold";
import type { PendingScan } from "@/src/lib/scanReview/publish";
import { posePhotos } from "@/src/lib/scanReview/review";
import {
  checkFirstLook,
  FIRST_LOOK_REVIEW_RULES,
  isFirstLookText,
  standingsFromValues,
  type AreaStanding,
  type FirstLookText,
} from "@/src/lib/scanReview/firstLookRules";

type PendingRow = {
  id: string;
  capturedAt: Date;
  pending: PendingScan | null;
  firstLook: FirstLookText | null;
};

/** The patient's newest scan that is still with the clinic. */
export async function loadPendingReview(userId: string): Promise<PendingRow | null> {
  await ensureScanReviewSchema(db);
  const found = (
    await db.execute(
      sql`SELECT id, captured_at, package, first_look FROM scan_reviews
          WHERE user_id = ${userId} AND status IN ('pending', 'publishing')
          ORDER BY captured_at DESC LIMIT 1`
    )
  ).rows[0] as Record<string, unknown> | undefined;
  if (!found) return null;
  return {
    id: String(found.id),
    capturedAt: new Date(found.captured_at as string),
    pending: (found.package ?? null) as PendingScan | null,
    firstLook: isFirstLookText(found.first_look) ? found.first_look : null,
  };
}

/** The front photo of the patient's waiting scan. Only ever their own. */
export async function firstLookPhoto(userId: string, preview: boolean): Promise<Response | null> {
  const row = await loadPendingReview(userId);
  if (!row?.pending) return null;
  const index = posePhotos(row.pending).front;
  if (index == null) return null;
  return scanImageNextResponse({
    imageUrl: row.pending.scanValues.imageUrl,
    faceCaptureImages: row.pending.scanValues.faceCaptureImages as never,
    index,
    preview,
  });
}

/** The front photo of the last scan from an earlier day, if there is one. */
export async function previousFrontPhoto(userId: string, before: Date) {
  const prev = await db.query.scans.findFirst({
    where: and(eq(scans.userId, userId), lt(scans.createdAt, startOfDay(before))),
    orderBy: [desc(scans.createdAt), desc(scans.id)],
    columns: { id: true, createdAt: true, faceCaptureImages: true },
  });
  if (!prev) return null;
  const gallery = buildFaceCaptureGallery(prev.id, prev.faceCaptureImages as FaceCaptureRef[] | null);
  const front = gallery?.find((g) => g.poseId === "centre") ?? gallery?.[0];
  return {
    date: prev.createdAt,
    url: front?.imageUrl ?? patientScanImagePath(prev.id, { preview: true }),
  };
}

function standingsOf(pending: PendingScan): AreaStanding[] {
  const v = pending.scanValues;
  const resolved = scanDisplayResolvedFromRow({
    overallScore: v.overallScore,
    acne: v.acne,
    wrinkles: v.wrinkles,
    pigmentation: v.pigmentation,
    hydration: v.hydration,
    texture: v.texture,
    scores: v.scores ?? {},
  }).resolvedRagParamValues as Record<string, unknown>;
  const values: Record<string, number> = {};
  for (const k of ["active_acne", "acne_scar", "pigmentation", "under_eye", "wrinkles", "sagging_volume"]) {
    if (typeof resolved[k] === "number") values[k] = resolved[k] as number;
  }
  return standingsFromValues(values);
}

const WRITER_RULES = `You write the "first look" a patient of SkinFit Wellness, a dermatology clinic in India, reads in the app while their scan waits for the clinic's dermatologist to review it. You speak as kAI, a warm, plain-spoken clinic coordinator talking to one person.

Return ONLY JSON with exactly these string fields:
- intro: one or two short sentences. Say this is a first look from kAI and that the clinic's dermatologist will confirm it in a detailed review. Use the patient's first name only if given.
- doing_well: one sentence about what looks strongest, naming one or both areas listed as "strongest".
- needs_attention: one sentence about what needs the most care, naming one or both areas listed as "needs the most care". Calm, never alarming.
- goal: one sentence with one gentle everyday habit for this week that suits those areas (sunscreen, gentle cleansing, moisturiser, sleep, water, not picking at skin).
- avoid: one sentence with one everyday thing to go easy on this week for those areas.

Hard rules: NO numbers or digits, no scores, grades, percentages or the words "score" and "points". Never compare with earlier scans or mention change. Mention only the six areas given in the DATA, using these words: breakouts, acne marks, dark spots, under-eye area, fine lines, firmness. Never name a medicine, ingredient, brand, treatment, device or any medical condition. Never say a cause. No exclamation marks, no emojis, no dashes. Plain English, short sentences, each field ends with a full stop.`;

const inFlight = new Map<string, Promise<boolean>>();
const attempts = new Map<string, number>();
const MAX_BUILDS_PER_REVIEW = 3;

async function writeFirstLook(userId: string, review: PendingRow): Promise<boolean> {
  const client = verifiedClient();
  if (!client || !review.pending) return false;
  const standings = standingsOf(review.pending);
  if (standings.length === 0) return false;

  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { name: true, skinType: true, primaryConcern: true },
  });
  const firstName = user?.name?.trim().split(/\s+/)[0] ?? "";
  const data = {
    first_name: /^[\p{L}'-]{1,24}$/u.test(firstName) ? firstName : null,
    skin_type: user?.skinType ?? null,
    patient_main_concern: user?.primaryConcern ?? null,
    areas: standings.map((s) => ({ area: s.words, standing: s.standing })),
  };

  const model = writerModel();
  const result = await runVerified<FirstLookText>({
    name: "first-look",
    generate: async (feedback) => {
      try {
        const completion = await client.chat.completions.create(
          {
            model,
            ...temperatureFor(model, 0.5),
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: WRITER_RULES },
              {
                role: "user",
                content: `DATA:\n${JSON.stringify(data)}${feedback ? `\n\n${feedbackBrief(feedback)}` : ""}`,
              },
            ],
          },
          { timeout: 90_000 }
        );
        const parsed = JSON.parse(completion.choices[0]?.message?.content ?? "") as unknown;
        return isFirstLookText(parsed)
          ? {
              intro: parsed.intro.trim(),
              doing_well: parsed.doing_well.trim(),
              needs_attention: parsed.needs_attention.trim(),
              goal: parsed.goal.trim(),
              avoid: parsed.avoid.trim(),
            }
          : null;
      } catch {
        return null;
      }
    },
    review: (candidate) =>
      aiReview({
        kind: "first look while the scan is under review",
        data,
        candidate,
        rules: FIRST_LOOK_REVIEW_RULES,
        softRules: [5, 6],
      }),
    codeCheck: (candidate) => checkFirstLook(candidate, standings),
  });
  if (!result) return false;

  await db.execute(
    sql`UPDATE scan_reviews SET first_look = ${JSON.stringify(result)}::jsonb
        WHERE id = ${review.id} AND status IN ('pending', 'publishing')`
  );
  return true;
}

/** Fire and forget. Safe on every page view: one build at a time per scan, and a few tries at most. */
export function scheduleFirstLook(userId: string, review: PendingRow): Promise<boolean> {
  const running = inFlight.get(review.id);
  if (running) return running;
  if ((attempts.get(review.id) ?? 0) >= MAX_BUILDS_PER_REVIEW) return Promise.resolve(false);
  attempts.set(review.id, (attempts.get(review.id) ?? 0) + 1);
  const work = writeFirstLook(userId, review)
    .catch((err) => {
      console.warn("[first-look] build failed", {
        review: review.id,
        error: err instanceof Error ? err.message : String(err),
      });
      return false;
    })
    .finally(() => inFlight.delete(review.id));
  inFlight.set(review.id, work);
  return work;
}

/** True while a first look is still being written (so the page can refresh by itself). */
export function firstLookIsBuilding(reviewId: string): boolean {
  return inFlight.has(reviewId) || (attempts.get(reviewId) ?? 0) < MAX_BUILDS_PER_REVIEW;
}
