import { describe, expect, it } from "vitest";
import { bestPhotoFor, bounds, marksOn, MAX_ZOOM, readZoomMarks, zoomFor, type ZoomMarks } from "@/src/lib/report/markZoom";
import type { StaffShape } from "@/src/lib/staffReview/model";

const dot = (view: "front" | "left", area: "active_acne" | "pigmentation", cx: number, cy: number): StaffShape =>
  ({ view, area, type: "circle", cx, cy, r: 0.02 });
const marks: ZoomMarks = {
  shapes: [dot("front", "pigmentation", 0.4, 0.5), dot("left", "active_acne", 0.5, 0.5), dot("left", "active_acne", 0.6, 0.6)],
  underEye: [[[[0.3, 0.4], [0.45, 0.4]], [[0.3, 0.4], [0.45, 0.44]]]],
  layered: true,
};
const photo = { w: 300, h: 400 };
const stage = { w: 360, h: 400 };

describe("zoom to a concern", () => {
  it("shows only the chosen area, on the photo with most of its marks", () => {
    expect(marksOn(marks, "centre", "pigmentation").count).toBe(1);
    expect(bestPhotoFor(marks, "active_acne", ["centre", "left"])).toBe(1);
    expect(bestPhotoFor(marks, "under_eye", ["left", "centre"])).toBe(1);
    expect(bestPhotoFor(marks, "wrinkles", ["left", "centre"])).toBe(1);
  });

  it("reads new reviews as separate layers and leaves older ones on the painted photo", () => {
    const scores = { active_acne: 70, acne_scar: 70, pigmentation: 70, under_eye: 70, wrinkles: 70, sagging_volume: 70 };
    const fresh = readZoomMarks({ staffReview: { scores, shapes: [], layered: true, underEye: marks.underEye } })!;
    expect([fresh.layered, fresh.underEye.length]).toEqual([true, 1]);
    const old = readZoomMarks({ staffReview: { scores, shapes: [] } })!;
    expect([old.layered, old.underEye]).toEqual([false, []]);
  });

  it("leaves 15% free on each side of widely spread marks", () => {
    const box = bounds([dot("front", "pigmentation", 0.3, 0.5), dot("front", "pigmentation", 0.7, 0.5)], [], 300, 400)!;
    const { scale } = zoomFor(box, photo, stage);
    expect((box[2] - box[0]) * scale).toBeCloseTo(360 * 0.7, 5);
  });

  it("never over-zooms a single spot, and does not move when there are no marks", () => {
    expect(zoomFor(bounds([dot("front", "pigmentation", 0.5, 0.5)], [], 300, 400), photo, stage).scale).toBe(MAX_ZOOM);
    expect(zoomFor(null, photo, stage)).toEqual({ scale: 1, x: 0, y: 0 });
  });
});
