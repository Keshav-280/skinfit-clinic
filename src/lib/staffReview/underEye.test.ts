import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modelUnderEyePhoto } from "@/src/lib/staffReview/underEye";
import type { StaffShape } from "@/src/lib/staffReview/model";

const photo = () =>
  sharp({ create: { width: 40, height: 50, channels: 3, background: "#c9a184" } }).jpeg().toBuffer();
const acne: StaffShape = { view: "front", area: "active_acne", type: "circle", cx: 0.5, cy: 0.5, r: 0.02 };
const reply = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));
const painted = { eyes: 1, marks: [[[[0.3, 0.4], [0.45, 0.4]], [[0.3, 0.4], [0.45, 0.45]]]], annotated_b64: Buffer.from("painted").toString("base64") };

describe("model under-eye marks on a staff-reviewed scan", () => {
  beforeEach(() => vi.stubEnv("SPOT_DETECTOR_SERVICE_URL", "http://detector"));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("returns the detector's painted photo when staff marked no under-eye", async () => {
    vi.stubGlobal("fetch", reply(painted));
    const marks = await modelUnderEyePhoto([acne], photo);
    expect(marks?.photo.toString()).toBe("painted");
    expect(marks?.eyes).toEqual(painted.marks);
  });

  it("stays out when staff marked the under-eye on any photo", async () => {
    const fetched = reply(painted);
    vi.stubGlobal("fetch", fetched);
    expect(await modelUnderEyePhoto([{ ...acne, view: "left", area: "under_eye" }], photo)).toBeNull();
    expect(fetched).not.toHaveBeenCalled();
  });

  it("keeps the plain photo when the detector finds nothing or fails", async () => {
    vi.stubGlobal("fetch", reply({ eyes: 0, annotated_b64: null }));
    expect(await modelUnderEyePhoto([acne], photo)).toBeNull();
    vi.stubGlobal("fetch", reply({}, 500));
    expect(await modelUnderEyePhoto([acne], photo)).toBeNull();
  });
});
