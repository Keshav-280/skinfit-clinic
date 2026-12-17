/**
 * Writes the WhatsApp templates as a page to copy into Meta's WhatsApp Manager.
 * Run: npx tsx scripts/export-whatsapp-templates.ts "C:\path\whatsapp-templates.html"
 */
import { writeFileSync } from "node:fs";
import { WA_TEMPLATES } from "../src/lib/whatsapp/templates";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const cards = Object.values(WA_TEMPLATES)
  .map(
    (t) => `<section><h2>${esc(t.name)}</h2>
<table>
<tr><th>Category</th><td>${t.category} (choose Utility, not Marketing)</td></tr>
<tr><th>Language</th><td>English (${t.language})</td></tr>
<tr><th>Body</th><td><pre>${esc(t.body)}</pre></td></tr>
<tr><th>Examples Meta asks for</th><td>${t.params.map((p, i) => `{{${i + 1}}} (${esc(p)}): <b>${esc(t.example[i] ?? "")}</b>`).join("<br>")}</td></tr>
</table></section>`
  )
  .join("\n");
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>SkinFit WhatsApp templates</title>
<style>body{font:14px/1.5 Calibri,Arial,sans-serif;color:#1E2A4A;margin:24px;max-width:820px}h1{font-size:20px}h2{font-size:16px;margin-top:26px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #b9c0dc;padding:7px 10px;vertical-align:top;text-align:left}th{background:#eef0f8;width:170px}pre{margin:0;font:inherit;white-space:pre-wrap}</style></head><body>
<h1>WhatsApp templates to submit in WhatsApp Manager</h1>
<p>Create each one under WhatsApp Manager, Message templates, Create template. Use the name exactly as written. Meta usually approves a Utility template within minutes to a day. The names below are what the app looks for; if you must use a different name, tell the developer so the setting can be changed.</p>
${cards}
</body></html>`;
const out = process.argv[2];
if (!out) throw new Error("Give the file to write as the first argument.");
writeFileSync(out, html, "utf8");
console.log(`Wrote ${out}`);
