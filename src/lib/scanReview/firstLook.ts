/**
 * Web-only: loads what the patient may see about a scan that is still waiting for the clinic's
 * review (its front photo, and a short first look with no scores), and writes that first look in
 * the background from the clinic's advice table. No AI is involved.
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
import { buildAdvice } from "@/src/lib/report/adviceLibrary";
import { priorityLines } from "@/src/lib/report/priorities";
import { ensureScanReviewSchema } from "@/src/lib/scanReview/hold";
import type { PendingScan } from "@/src/lib/scanReview/publish";
import { posePhotos } from "@/src/lib/scanReview/review";
import {
  hasEarlyPigmentation,
  hasYoungUnderEyeConcern,
  isFirstLookText,
  withFixedWording,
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

function valuesOf(pending: PendingScan): Record<string, number> {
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
  return values;
}

/** The same short note for every patient: only the first name changes. */
const firstLookIntro = (firstName: string | null) =>
  `${firstName ? `Hi ${firstName}, this` : "This"} is a first look from kAI. The clinic's dermatologist will confirm it in a detailed review.`;

const inFlight = new Map<string, Promise<boolean>>();
const attempts = new Map<string, number>();
const MAX_BUILDS_PER_REVIEW = 3;

/**
 * The first look is chosen by code from the clinic's advice table, never written by the AI, so the
 * same results always read the same and it is ready the moment the scan has been read.
 */
async function writeFirstLook(userId: string, review: PendingRow): Promise<boolean> {
  if (!review.pending) return false;
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { name: true, age: true, primaryConcern: true },
  });
  const values = valuesOf(review.pending);
  if (Object.keys(values).length < 3) return false;
  const earlyPigmentation = hasEarlyPigmentation(user?.age, values.pigmentation);
  const youngUnderEye = hasYoungUnderEyeConcern(user?.age, values.under_eye);
  const advice = buildAdvice({
    values,
    concern: user?.primaryConcern,
    age: user?.age,
    // These two have the clinic's own fixed wording, added below.
    fixedAreas: [...(earlyPigmentation ? (["pigmentation"] as const) : []), ...(youngUnderEye ? (["under_eye"] as const) : [])],
  });
  if (!advice) return false;
  const firstName = user?.name?.trim().split(/\s+/)[0] ?? "";
  const text: FirstLookText = {
    intro: firstLookIntro(/^[\p{L}'-]{1,24}$/u.test(firstName) ? firstName : null),
    doing_well: advice.doingWell,
    needs_attention: advice.needsAttention,
    goal: advice.goals,
    avoid: advice.caution,
  };
  await db.execute(
    sql`UPDATE scan_reviews SET first_look = ${JSON.stringify({
          ...withFixedWording(text, { earlyPigmentation, youngUnderEye }),
          priorities: priorityLines(advice.priorities),
        })}::jsonb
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
