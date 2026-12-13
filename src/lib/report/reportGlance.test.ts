import { afterEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { buildGlance, whereLine } from "@/src/lib/report/reportGlance";
import { validateGeneratedReport } from "@/src/lib/reportCopyGuard";
import { faceAreasOfMarks } from "@/src/lib/staffReview/faceAreas";
import type { StaffShape } from "@/src/lib/staffReview/model";

const scores = { staffReview: { where: { active_acne: ["cheeks", "chin and jaw"], pigmentation: ["forehead", "<b>"] } } };
const llm = {
  summary: "Hi Asha. Your dark spots look a little lighter. The rest held steady.",
  glance: { doing_well: "Fine lines are your strongest area.", needs_attention: "Breakouts have the most room to improve.", avoid: "Try not to pick at spots." },
  actions: [{ title: "Wear sunscreen before you step out" }],
};

describe("report at a glance", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("shows the opening of the summary, the AI lines and where staff marked", () => {
    const g = buildGlance({ llm, scores })!;
    expect(g.intro).toBe("Hi Asha. Your dark spots look a little lighter.");
    expect(g.lines.map((l) => l.label)).toEqual(["Doing well", "Needs attention", "Where", "This week", "Avoid"]);
    // Only the area that needs attention is located.
    expect(whereLine(scores, llm.glance.needs_attention)).toBe("Breakouts: cheeks, chin and jaw.");
    expect(whereLine(scores, "Dark spots have the most room to improve.")).toBe("Dark spots: forehead.");
    expect(whereLine(scores, "Dark circles have the most room to improve.")).toBe("");
  });

  it("shows nothing without an AI report, and no Where line for older scans", () => {
    expect(buildGlance({ llm: null, scores })).toBeNull();
    expect(whereLine({}, "Breakouts have the most room to improve.")).toBe("");
  });

  it("rejects spot counts and skin type, which the scan did not measure", () => {
    const check = (summary: string) => validateGeneratedReport({ summary }, {}).join();
    expect(check("So a few more pimples are showing.")).toContain("more or fewer spots");
    expect(check("You told us your skin is oily.")).toContain("skin type");
    expect(check("Your breakouts score went down a little.")).not.toContain("more or fewer spots");
  });

  it("rejects an over-long glance line", () => {
    const long = `${"word ".repeat(30).trim()}.`;
    expect(validateGeneratedReport({ glance: { avoid: long } }, {}).join()).toContain("glance avoid is too long");
  });

  it("rejects a forecast or an unmeasured claim in the measured lines", () => {
    const issues = validateGeneratedReport({ glance: { needs_attention: "Breakouts can change within a week." } }, {});
    expect(issues.join()).toContain("did not measure");
  });

  it("collects face areas for marks, skipping under-eye, and never blocks", async () => {
    vi.stubEnv("SPOT_DETECTOR_SERVICE_URL", "http://detector");
    const photo = () => sharp({ create: { width: 20, height: 20, channels: 3, background: "#aaa" } }).jpeg().toBuffer();
    const dot: StaffShape = { view: "front", area: "active_acne", type: "circle", cx: 0.3, cy: 0.5, r: 0.02 };
    const fetched = vi.fn(async () => new Response(JSON.stringify({ areas: ["cheeks", "nose", "cheeks"] })));
    vi.stubGlobal("fetch", fetched);
    expect(await faceAreasOfMarks([dot, dot, dot, { ...dot, area: "under_eye" }], photo)).toEqual({
      active_acne: ["cheeks", "nose"],
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    expect(await faceAreasOfMarks([dot], photo)).toEqual({});
  });
});
