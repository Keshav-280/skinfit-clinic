import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withModelUnderEye } from "@/src/lib/staffReview/underEye";
import type { StaffShape } from "@/src/lib/staffReview/model";

const photo = () =>
  sharp({ create: { width: 40, height: 50, channels: 3, background: "#c9a184" } }).jpeg().toBuffer();
const curve = [{ x: 0.3, y: 0.45 }, { x: 0.4, y: 0.47 }];
const acne: StaffShape = { view: "front", area: "active_acne", type: "circle", cx: 0.5, cy: 0.5, r: 0.02 };
const reply = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("model under-eye marks on a staff-reviewed scan", () => {
  beforeEach(() => vi.stubEnv("SPOT_DETECTOR_SERVICE_URL", "http://detector"));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("adds them to the front photo when staff marked no under-eye", async () => {
    vi.stubGlobal("fetch", reply({ curves: [curve] }));
    const out = await withModelUnderEye([acne], photo);
    expect(out).toEqual([acne, { view: "front", area: "under_eye", type: "curve", points: curve, auto: true }]);
  });

  it("stays out when staff marked the under-eye on any photo", async () => {
    const fetched = reply({ curves: [curve] });
    vi.stubGlobal("fetch", fetched);
    const mine: StaffShape = { ...acne, view: "left", area: "under_eye" };
    expect(await withModelUnderEye([mine], photo)).toEqual([mine]);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("never blocks the send when the detector fails", async () => {
    vi.stubGlobal("fetch", reply({}, 500));
    expect(await withModelUnderEye([acne], photo)).toEqual([acne]);
  });
});
