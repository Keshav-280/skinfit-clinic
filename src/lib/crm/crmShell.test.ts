import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs build script
import { generatedLabSource, generatedLeadReaderSource, generatedModuleSource } from "../../../crm/build.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

describe("clinic CRM page", () => {
  it("the generated page matches its sources (run `node crm/build.mjs` after editing crm/)", () => {
    const onDisk = readFileSync(join(process.cwd(), "src/lib/crm/crmShell.generated.ts"), "utf8");
    expect(onDisk).toBe(generatedModuleSource());
  });
  it("the server's copy of the lead reader matches the screen's", () => {
    expect(readFileSync(join(process.cwd(), "src/lib/wa/leadReader.generated.ts"), "utf8")).toBe(generatedLeadReaderSource());
    expect(readFileSync(join(process.cwd(), "src/lib/wa/labShell.generated.ts"), "utf8")).toBe(generatedLabSource());
  });
  it("carries no patient data inside the code", () => {
    const html = readFileSync(join(process.cwd(), "src/lib/crm/crmShell.generated.ts"), "utf8");
    expect(html).not.toMatch(/SFV3\d\d/); // client numbers
    expect(html).not.toMatch(/\+91\d{10}/); // phone numbers
    expect(html).not.toMatch(/indexedDB/); // no local copy of the data
  });
  it("uses only SkinFit brand colours (plus white)", () => {
    // app/globals.css: skinfit / kai palette
    const brand = new Set(["#1E1B31", "#242A5F", "#5B66A1", "#A8AECD", "#DF9DA4", "#F8EDEE", "#EFCCCE", "#FAF8F5", "#F0EAE2", "#DCCFC0", "#E4E6F0", "#4E9B72", "#D4A03F", "#C4694F", "#FFF", "#FFFFFF"]);
    const files = ["crm/style.css", ...readdirSync(join(process.cwd(), "crm/js")).map((f) => "crm/js/" + f)];
    const bad: string[] = [];
    for (const f of files) {
      const text = readFileSync(join(process.cwd(), f), "utf8");
      for (const m of text.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) if (!brand.has(m[0].toUpperCase())) bad.push(`${f}: ${m[0]}`);
      // rgba() tints must be built from brand colours or white
      for (const m of text.matchAll(/rgba\((\d+),\s*(\d+),\s*(\d+)/g)) {
        const hex = "#" + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase();
        if (!brand.has(hex)) bad.push(`${f}: ${m[0]})`);
      }
    }
    expect(bad).toEqual([]);
  });
});
