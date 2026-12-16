import { describe, expect, it } from "vitest";
import {
  apiBaseFromViewerConfig,
  fromViewerData,
  isAllowedPhotoUrl,
  isMakerViewerHost,
  looseReportLink,
  nameMatch,
  parseReportLink,
  readMedixoraData,
  reportProblem,
} from "@/src/lib/medixora/report";

const photo = (face: string, light: string, name: string) => ({
  FaceType: face,
  LightType: light,
  Pic: `https://bitmoji-sgp.s3.ap-southeast-1.amazonaws.com/${name}.jpg`,
});

describe("Medixora links", () => {
  const good = "https://ff.sdetect.vip/h5app/#/report?report_sn=123456789012345&token=abcdefgh12345678";

  it("accepts a report link", () => {
    expect(parseReportLink(good)?.apiBase).toBe("https://a3ff-api.bitmoji-zm.com");
  });

  it("refuses every other address, even with the same parameters", () => {
    for (const bad of [
      good.replace("https", "http"),
      good.replace("ff.sdetect.vip", "evil.example"),
      good.replace("ff.sdetect.vip", "ff.sdetect.vip.evil.example"),
      good.replace("ff.sdetect.vip", "user@ff.sdetect.vip"),
      "https://ff.sdetect.vip/h5app/#/report",
      "just some text",
    ]) {
      expect(parseReportLink(bad), bad).toBeNull();
    }
  });

  it("only downloads photos from the machine maker's storage", () => {
    expect(isAllowedPhotoUrl(photo("2", "1", "a").Pic)).toBe(true);
    expect(isAllowedPhotoUrl("https://evil.s3.ap-southeast-1.amazonaws.com/a.jpg")).toBe(false);
    expect(isAllowedPhotoUrl("https://169.254.169.254/latest")).toBe(false);
  });
});

describe("when Medixora moves its links", () => {
  const moved = "https://ff-emerge.sdetect.vip/h5app/#/report?report_sn=123456789012345&token=abcdefgh12345678&group=report";

  it("knows the December 2026 viewer", () => {
    expect(parseReportLink(moved)?.apiBase).toBe("https://a3ff-api-emerge.bitmoji-zm.com");
  });
  it("still reads the number and key from an address it has never seen", () => {
    expect(looseReportLink(moved.replace("ff-emerge.sdetect.vip", "new.example"))?.reportSn).toBe("123456789012345");
    expect(looseReportLink("https://new.example/page")).toBeNull();
  });
  it("only asks the maker's own sites for their server, and only believes the maker's servers", () => {
    expect(isMakerViewerHost("xx.sdetect.vip")).toBe(true);
    expect(isMakerViewerHost("sdetect.vip.evil.example")).toBe(false);
    expect(apiBaseFromViewerConfig("window.c = { server: 'https://a3xx-api.bitmoji-zm.com' }")).toBe("https://a3xx-api.bitmoji-zm.com");
    expect(apiBaseFromViewerConfig("window.c = { server: 'https://evil.example' }")).toBeNull();
    expect(apiBaseFromViewerConfig("server: 'https://x.bitmoji-zm.com.evil.example'")).toBeNull();
  });
  it("reads the new viewer's data the same way as the old", () => {
    const report = readMedixoraData(
      fromViewerData(
        {
          BaseURL: "https://sgp-img.sdetect.vip",
          Urls: { "a/12.jpg": "a/12.jpg?s=1" },
          Source: { Images: [{ LightId: 1, RegionId: 2, Pic: "a/12.jpg" }, { LightId: 1, RegionId: 1, Pic: "a/11.jpg" }] },
          result: [
            { Name: "Deep pigment", RegionId: 2, Score: 64 },
            { Name: "Acne", RegionId: 2, Score: 42 },
            { Name: "Acne", RegionId: 3, Score: 43 },
          ],
        },
        {
          OverAll: { score: 65, create_time: "2026-12-07 19:55:08", skin_16x: { level_name: "DRPW" } },
          Customer: { name: "A***", sex: "\u7537", age: 32, count: 1, phone: "9999999999" },
        }
      )
    );
    expect(report.photoUrls.front).toBe("https://sgp-img.sdetect.vip/a/12.jpg?s=1");
    expect(report.photoUrls.left).toBe("https://sgp-img.sdetect.vip/a/11.jpg");
    expect(report.scores.map((s) => s.name)).toEqual(["Acne", "Deep Pigment"]);
    expect(report.overallScore).toBe(65);
    expect(report.customer.gender).toBe("Male");
    expect(report.skinTypeCode).toBe("DRPW");
    expect(JSON.stringify(report)).not.toContain("9999999999");
    expect(reportProblem(report)).toBeNull();
  });
});

describe("Medixora data", () => {
  const report = readMedixoraData({
    Score: "54",
    DeviceCreateTime: "2026-07-03 13:30:23",
    Customer: { Name: "Asha Rao", Sex: "female", Age: "31", Phone: "9999999999", Avatar: "x" },
    CollectImage: [photo("1", "1", "left"), photo("2", "11", "red"), photo("2", "1", "front"), photo("3", "1", "right")],
    ResultDetail: [
      { Name: "Pores", FaceType: "2", Score: "41" },
      { Name: "Acne", FaceType: "1", Score: "82" },
      { Name: "Acne", FaceType: "2", Score: "60" },
      { Name: "Acne", FaceType: "3", Score: "72" },
    ],
  });

  it("takes the white-light front, left and right photos only", () => {
    expect(report.photoUrls.front).toContain("front.jpg");
    expect(report.photoUrls.left).toContain("left.jpg");
    expect(report.photoUrls.right).toContain("right.jpg");
    expect(JSON.stringify(report.photoUrls)).not.toContain("red.jpg");
  });

  it("puts each score under the right view and keeps no phone number", () => {
    expect(report.scores[0]).toEqual({ name: "Acne", front: 60, left: 82, right: 72 });
    expect(report.scores[1]).toEqual({ name: "Pores", front: 41, left: null, right: null });
    expect(JSON.stringify(report)).not.toContain("9999999999");
    expect(reportProblem(report)).toBeNull();
  });

  it("refuses a report without a front photo or scores", () => {
    expect(reportProblem(readMedixoraData({}))).not.toBeNull();
  });

  it("warns when the machine name does not look like the chosen patient", () => {
    expect(nameMatch("Ms. Asha", "Asha Rao")).toBe("match");
    expect(nameMatch("Priya Shah", "Asha Rao")).toBe("different");
    expect(nameMatch("A**a", "Asha Rao")).toBe("unknown");
    expect(nameMatch("", "Asha Rao")).toBe("unknown");
  });
});
