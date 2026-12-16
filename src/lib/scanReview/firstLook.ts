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
import { KAI_REPORT_HOUSE_RULES } from "@/src/lib/report/houseRules";
import { pickPriorities, priorityLines } from "@/src/lib/report/priorities";
import { SKIN_CAUTIONS, type CautionArea } from "@/src/lib/report/skinCautions";
import { ensureScanReviewSchema } from "@/src/lib/scanReview/hold";
import type { PendingScan } from "@/src/lib/scanReview/publish";
import { posePhotos } from "@/src/lib/scanReview/review";
import {
  checkFirstLook,
  hasEarlyPigmentation,
  withFixedWording,
  hasYoungUnderEyeConcern,
  FIRST_LOOK_REVIEW_RULES,
  isFirstLookText,
  isUnderWrinkleAge,
  WRINKLE_CONCERN_AGE,
  WRINKLE_WORDS,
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

const WRITER_RULES = `You write the "first look" a patient of SkinFit Wellness, a dermatology clinic in India, reads in the app while their scan waits for the clinic's dermatologist to review it. You speak as kAI, a warm, plain-spoken clinic coordinator talking to one person.

Return ONLY JSON with exactly these fields (strings, except goals):
- intro: one or two short sentences. Say this is a first look from kAI and that the clinic's dermatologist will confirm it in a detailed review. Use the patient's first name only if given.
- doing_well: one sentence naming one or both areas listed as "looks good", worded as "... is an area of strength in your skin" or "... concerns are minimal in your current scan".
- needs_attention: one sentence naming one or both areas listed as "needs care", worded as "... is your biggest opportunity right now" or "... is the key area to focus on right now". Calm, never alarming.
- goals: a JSON array of 3 or 4 strings, the weekly skin goals. Each is one sentence of 8 to 28 words: one concrete thing to do this week, how often or when, and why it may help THIS patient's areas. Choose them from the SKIN KNOWLEDGE given, matched to the areas that need care (including dark spots or the under-eye area if listed under also_help) and to their skin type. No two lines about the same habit, and no empty advice such as "keep a routine". Cleanser, toner, moisturiser and sunscreen may be named as kinds of product.
- avoid: one sentence with one everyday thing to go easy on this week for those areas.

Hard rules: NO numbers or digits, no scores, grades, percentages or the words "score" and "points". Never compare with earlier scans or mention change. Mention only the six areas given in the DATA, using these words: breakouts, acne marks, dark spots, under-eye area, fine lines, firmness. Never name a medicine, ingredient, brand, treatment, device or any medical condition. Never say a cause. No exclamation marks, no emojis, no dashes. Plain English that a school child understands, short sentences, each field ends with a full stop. The reader must never wonder whether something is good or bad: say "looks good" or "needs care". Never write "strong", "strongest", "weak" or "weakest" ("an area of strength" is allowed): readers take "strongest" to mean the worst. Where a line says a habit helps the skin, use "may" or "helps to".`;

const UNDER_AGE_RULE = `This patient is under ${WRINKLE_CONCERN_AGE}. Never present wrinkles or fine lines as a problem, something to watch or something to care for, in any field. You may only mention them in doing_well, as a strength (very few fine lines, smooth skin).`;

const NO_PIGMENTATION_RULE = `Do not mention dark spots, pigmentation or uneven tone in any field. The clinic writes that part itself.`;

const NO_UNDER_EYE_RULE = `Do not mention the under-eye area or dark circles in any field. The clinic writes that part itself.`;

/** The clinic's own notes on Indian skin, already used by the full report. No web search for patient advice. */
const SKIN_KNOWLEDGE = KAI_REPORT_HOUSE_RULES.slice(
  KAI_REPORT_HOUSE_RULES.indexOf("INDIAN SKIN AND CONCERN KNOWLEDGE"),
  KAI_REPORT_HOUSE_RULES.indexOf("IN-CLINIC TREATMENT OPTIONS")
);

/** The caution follows the patient's first priority, from the clinic's own list. */
function withCaution(text: FirstLookText, priorities: CautionArea[]): FirstLookText {
  return priorities[0] ? { ...text, avoid: SKIN_CAUTIONS[priorities[0]] } : text;
}

const inFlight = new Map<string, Promise<boolean>>();
const attempts = new Map<string, number>();
const MAX_BUILDS_PER_REVIEW = 3;

async function writeFirstLook(userId: string, review: PendingRow): Promise<boolean> {
  const client = verifiedClient();
  if (!client || !review.pending) return false;
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { name: true, age: true, skinType: true, primaryConcern: true },
  });
  const underWrinkleAge = isUnderWrinkleAge(user?.age);
  const values = valuesOf(review.pending);
  const earlyPigmentation = hasEarlyPigmentation(user?.age, values.pigmentation);
  const youngUnderEye = hasYoungUnderEyeConcern(user?.age, values.under_eye);
  const priorities = pickPriorities(values, user?.primaryConcern, underWrinkleAge ? ["wrinkles"] : []);
  // The first priority is what the AI writes about as needing care.
  const ranking = priorities[0]
    ? { ...values, [priorities[0]]: Math.min(...Object.values(values)) - 1 }
    : values;
  const standings = standingsFromValues(ranking, { underWrinkleAge, earlyPigmentation, youngUnderEye });
  if (standings.length === 0) return false;
  const concern = user?.primaryConcern ?? null;
  const firstName = user?.name?.trim().split(/\s+/)[0] ?? "";
  const data = {
    first_name: /^[\p{L}'-]{1,24}$/u.test(firstName) ? firstName : null,
    skin_type: user?.skinType ?? null,
    patient_main_concern: underWrinkleAge && concern && WRINKLE_WORDS.test(concern) ? null : concern,
    wrinkles_are_never_a_problem: underWrinkleAge,
    also_help: [earlyPigmentation ? "dark spots" : "", youngUnderEye ? "under-eye area" : ""].filter(Boolean),
    areas: standings.map((s) => ({
      area: s.words,
      standing:
        s.standing === "strongest" ? "looks good" : s.standing === "needs the most care" ? "needs care" : "in between",
    })),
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
              {
                role: "system",
                content: [
                  WRITER_RULES,
                  underWrinkleAge ? UNDER_AGE_RULE : "",
                  earlyPigmentation ? NO_PIGMENTATION_RULE : "",
                  youngUnderEye ? NO_UNDER_EYE_RULE : "",
                ]
                  .filter(Boolean)
                  .join("\n\n"),
              },
              {
                role: "user",
                content: `SKIN KNOWLEDGE (background only, never quote it):\n${SKIN_KNOWLEDGE}\n\nDATA:\n${JSON.stringify(data)}${feedback ? `\n\n${feedbackBrief(feedback)}` : ""}`,
              },
            ],
          },
          { timeout: 90_000 }
        );
        const raw = JSON.parse(completion.choices[0]?.message?.content ?? "") as Record<string, unknown>;
        const goals = Array.isArray(raw.goals) ? raw.goals.filter((g): g is string => typeof g === "string") : [];
        const parsed: unknown = { ...raw, goal: goals.map((g) => g.replace(/\s+/g, " ").trim()).join("\n") };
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
    codeCheck: (candidate) => checkFirstLook(candidate, standings, { underWrinkleAge, earlyPigmentation, youngUnderEye }),
  });
  if (!result) return false;

  await db.execute(
    sql`UPDATE scan_reviews SET first_look = ${JSON.stringify(
          {
            ...withFixedWording(withCaution(result, priorities), { earlyPigmentation, youngUnderEye }),
            priorities: priorityLines(priorities),
          }
        )}::jsonb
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
