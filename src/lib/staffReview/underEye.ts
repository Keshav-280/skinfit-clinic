/**
 * When staff send a scan without marking the under-eyes, the spot detector draws them on the front
 * photo, exactly as it does on model-only reports. Staff markings are painted on top afterwards.
 * Staff under-eye marks always win. A detector fault never blocks the send.
 */
import sharp from "sharp";
import { getFaceAnalysisServiceSecret } from "@/src/lib/faceAnalysisEnv";
import type { EyeMark, StaffShape } from "@/src/lib/staffReview/model";

export type UnderEyeMarks = { photo: Buffer; eyes: EyeMark[] };

/** The front photo with the detector's crescents, or null when it should not or could not draw. */
export async function modelUnderEyePhoto(
  staffShapes: StaffShape[],
  frontPhoto: () => Promise<Buffer | null>
): Promise<UnderEyeMarks | null> {
  if (staffShapes.some((s) => s.area === "under_eye")) return null;
  const baseUrl = process.env.SPOT_DETECTOR_SERVICE_URL?.trim();
  if (!baseUrl) return null;
  try {
    const photo = await frontPhoto();
    if (!photo) return null;
    // Upright and at the size the patient gets, so the dashes are not shrunk afterwards.
    const upright = await sharp(photo)
      .rotate()
      .resize({ width: 1400, height: 1400, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 92 })
      .toBuffer();
    const form = new FormData();
    form.append("file", new File([new Uint8Array(upright)], "front.jpg", { type: "image/jpeg" }));
    const secret = getFaceAnalysisServiceSecret();
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/under-eye`, {
      method: "POST",
      body: form,
      headers: secret ? { "X-API-Key": secret } : {},
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`under-eye model responded ${res.status}`);
    const body = (await res.json()) as { eyes?: number; annotated_b64?: string | null; marks?: EyeMark[] };
    console.info("under-eye model marks", { eyes: body.eyes ?? 0 });
    return body.annotated_b64
      ? { photo: Buffer.from(body.annotated_b64, "base64"), eyes: body.marks ?? [] }
      : null;
  } catch (e) {
    console.warn("under-eye model skipped", e instanceof Error ? e.message : e);
    return null;
  }
}
