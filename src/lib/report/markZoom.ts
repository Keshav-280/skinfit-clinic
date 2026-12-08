/**
 * Where the staff marks of one concern sit, and how far to zoom so they fill the screen with room
 * to spare. Pure module (safe in the browser).
 */
import { readStaffReview, type EyeMark, type StaffAreaKey, type StaffShape } from "@/src/lib/staffReview/model";

export type Box = [number, number, number, number];
export type ZoomMarks = {
  shapes: StaffShape[];
  /** The detector's under-eye crescents, used when staff marked no under-eye. */
  underEye: EyeMark[];
  /** Newer reviews: the report shows the clean photo and draws every mark itself. */
  layered: boolean;
};

/** Share of the screen left empty on each side of the marks. */
export const MARGIN = 0.15;
/** Beyond this a single spot fills the screen and the patient cannot tell where it is. */
export const MAX_ZOOM = 2.8;

const VIEW_OF_POSE: Record<string, string> = { centre: "front", left: "left", right: "right" };
const AREA_OF_CONCERN: Record<string, StaffAreaKey> = {
  acne: "active_acne",
  acne_scars: "acne_scar",
  pigmentation: "pigmentation",
  under_eye: "under_eye",
  wrinkles: "wrinkles",
  sagging_volume: "sagging_volume",
};
export const areaOfConcern = (id: string): StaffAreaKey | null => AREA_OF_CONCERN[id] ?? null;

const isPoint = (p: unknown) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number");
const isEye = (e: unknown): e is EyeMark =>
  Array.isArray(e) && e.length > 0 && e.every((line) => Array.isArray(line) && line.length > 1 && line.every(isPoint));

export function readZoomMarks(scores: unknown): ZoomMarks | null {
  const review = readStaffReview(scores);
  if (!review) return null;
  const raw = (scores as { staffReview?: { underEye?: unknown; layered?: unknown } }).staffReview;
  return {
    shapes: review.shapes,
    underEye: Array.isArray(raw?.underEye) ? raw.underEye.filter(isEye) : [],
    layered: raw?.layered === true,
  };
}

/** The marks of one area (or all, with null) on one photo. */
export function marksOn(marks: ZoomMarks, pose: string, area: StaffAreaKey | null) {
  const view = VIEW_OF_POSE[pose];
  const shapes = marks.shapes.filter((s) => s.view === view && (!area || s.area === area));
  const eyes = view === "front" && (!area || area === "under_eye") ? marks.underEye : [];
  return { shapes, eyes, count: shapes.length + eyes.length };
}

/** Index of the photo with the most marks for the area; the front photo when there are none. */
export function bestPhotoFor(marks: ZoomMarks, area: StaffAreaKey, poses: string[]): number {
  const counts = poses.map((pose) => marksOn(marks, pose, area).count);
  const most = Math.max(0, ...counts);
  const index = most > 0 ? counts.indexOf(most) : poses.indexOf("centre");
  return Math.max(0, index);
}

/** The rectangle around every mark, in pixels of a photo drawn at width x height. */
export function bounds(shapes: StaffShape[], eyes: EyeMark[], width: number, height: number): Box | null {
  const xs: number[] = [];
  const ys: number[] = [];
  const add = (x: number, y: number, r = 0) => {
    xs.push(x - r, x + r);
    ys.push(y - r, y + r);
  };
  for (const s of shapes) {
    if (s.type === "circle") add(s.cx * width, s.cy * height, s.r * width);
    else if (s.type === "line") {
      add(s.x1 * width, s.y1 * height);
      add(s.x2 * width, s.y2 * height);
    } else for (const p of s.points) add(p.x * width, p.y * height);
  }
  for (const [x, y] of eyes.flat(2)) add(x * width, y * height);
  return xs.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : null;
}

/**
 * Scale and shift (applied about the photo's centre) that put the marks in the middle of the stage
 * with MARGIN to spare. The photo is never pulled away from an edge it could still cover.
 */
export function zoomFor(
  box: Box | null,
  photo: { w: number; h: number },
  stage: { w: number; h: number }
): { scale: number; x: number; y: number } {
  if (!box) return { scale: 1, x: 0, y: 0 };
  const room = 1 - 2 * MARGIN;
  const fit = Math.min(
    (stage.w * room) / Math.max(1, box[2] - box[0]),
    (stage.h * room) / Math.max(1, box[3] - box[1])
  );
  const scale = Math.min(MAX_ZOOM, Math.max(1, fit));
  const shift = (centre: number, size: number, space: number) => {
    const limit = Math.max(0, (size * scale - space) / 2);
    return Math.min(limit, Math.max(-limit, (size / 2 - centre) * scale));
  };
  return {
    scale,
    x: shift((box[0] + box[2]) / 2, photo.w, stage.w),
    y: shift((box[1] + box[3]) / 2, photo.h, stage.h),
  };
}
