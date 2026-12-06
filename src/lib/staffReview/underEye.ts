/**
 * When staff send a scan without marking the under-eyes, the spot detector's under-eye model marks
 * them on the front photo. Staff markings always win. A detector fault never blocks the send.
 */
import sharp from "sharp";
import { getFaceAnalysisServiceSecret } from "@/src/lib/faceAnalysisEnv";
import { sanitizeShapes, type StaffShape } from "@/src/lib/staffReview/model";

/** `auto` is kept in the stored review so model marks are never mistaken for staff labels. */
export type SentShape = StaffShape & { auto?: true };

async function modelCurves(photo: Buffer, baseUrl: string): Promise<SentShape[]> {
  // Same orientation as the photo the marks are painted on.
  const upright = await sharp(photo).rotate().jpeg({ quality: 92 }).toBuffer();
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
  const body = (await res.json()) as { curves?: unknown };
  const curves = Array.isArray(body.curves) ? body.curves : [];
  return sanitizeShapes(
    curves.map((points) => ({ view: "front", area: "under_eye", type: "curve", points }))
  ).map((s) => ({ ...s, auto: true as const }));
}

export async function withModelUnderEye(
  staffShapes: StaffShape[],
  frontPhoto: () => Promise<Buffer | null>
): Promise<SentShape[]> {
  if (staffShapes.some((s) => s.area === "under_eye")) return staffShapes;
  const baseUrl = process.env.SPOT_DETECTOR_SERVICE_URL?.trim();
  if (!baseUrl) return staffShapes;
  try {
    const photo = await frontPhoto();
    if (!photo) return staffShapes;
    const added = await modelCurves(photo, baseUrl);
    console.info("under-eye model marks", { count: added.length });
    return [...staffShapes, ...added];
  } catch (e) {
    console.warn("under-eye model skipped", e instanceof Error ? e.message : e);
    return staffShapes;
  }
}
