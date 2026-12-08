/**
 * Reads which parts of the face the staff marks sit on ("cheeks", "forehead"...), using the spot
 * detector's face landmarks. Under-eye marks are skipped: their place is their name. A detector
 * fault never blocks the send; the report then has no "Where" line.
 */
import sharp from "sharp";
import { getFaceAnalysisServiceSecret } from "@/src/lib/faceAnalysisEnv";
import { VIEWS, type PhotoView, type StaffAreaKey, type StaffShape } from "@/src/lib/staffReview/model";

export type MarkedAreas = Partial<Record<StaffAreaKey, string[]>>;

const anchor = (s: StaffShape): [number, number] => {
  if (s.type === "circle") return [s.cx, s.cy];
  if (s.type === "line") return [(s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2];
  const mid = s.points[Math.floor(s.points.length / 2)]!;
  return [mid.x, mid.y];
};

export async function faceAreasOfMarks(
  shapes: StaffShape[],
  readPhoto: (view: PhotoView) => Promise<Buffer | null>
): Promise<MarkedAreas> {
  const baseUrl = process.env.SPOT_DETECTOR_SERVICE_URL?.trim();
  if (!baseUrl) return {};
  const counts = new Map<StaffAreaKey, Map<string, number>>();
  try {
    for (const view of VIEWS) {
      const mine = shapes.filter((s) => s.view === view && s.area !== "under_eye");
      if (mine.length === 0) continue;
      const photo = await readPhoto(view);
      if (!photo) continue;
      const form = new FormData();
      const upright = await sharp(photo).rotate().jpeg({ quality: 90 }).toBuffer();
      form.append("file", new File([new Uint8Array(upright)], `${view}.jpg`, { type: "image/jpeg" }));
      form.append("points", JSON.stringify(mine.map(anchor)));
      const secret = getFaceAnalysisServiceSecret();
      const res = await fetch(`${baseUrl.replace(/\/$/, "")}/face-areas`, {
        method: "POST",
        body: form,
        headers: secret ? { "X-API-Key": secret } : {},
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`face areas responded ${res.status}`);
      const names = ((await res.json()) as { areas?: unknown[] }).areas ?? [];
      mine.forEach((shape, i) => {
        const name = names[i];
        if (typeof name !== "string") return;
        const byName = counts.get(shape.area) ?? new Map<string, number>();
        byName.set(name, (byName.get(name) ?? 0) + 1);
        counts.set(shape.area, byName);
      });
    }
  } catch (e) {
    console.warn("face areas skipped", e instanceof Error ? e.message : e);
    return {};
  }
  return Object.fromEntries(
    [...counts].map(([area, byName]) => [
      area,
      [...byName].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name),
    ])
  );
}
