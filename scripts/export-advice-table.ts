/**
 * Writes the clinic's advice table as one printable page, for the doctor to read and correct.
 * Run: npx tsx scripts/export-advice-table.ts "C:\path\advice-table.html"
 */
import { writeFileSync } from "node:fs";
import { ADVICE, SEVERITY_BANDS } from "../src/lib/report/adviceLibrary";
import { AREA_TITLES } from "../src/lib/report/priorities";
import { CAUTION_AREAS } from "../src/lib/report/skinCautions";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const sections = CAUTION_AREAS.map((area) => {
  const rows = [...SEVERITY_BANDS].map((b) => {
    const a = ADVICE[area][b.band];
    return `<tr>
  <td class="lvl"><b>${esc(b.label)}</b><br>score ${b.from} to ${b.to}</td>
  <td contenteditable="true">${esc(a.status)}</td>
  <td contenteditable="true"><ol>${a.goals.map((g) => `<li>${esc(g.text)}</li>`).join("")}</ol></td>
  <td contenteditable="true">${esc(a.caution)}</td>
  <td class="note" contenteditable="true"></td>
</tr>`;
  });
  return `<h2>${esc(AREA_TITLES[area])}</h2>
<table><thead><tr><th>Level</th><th>What the patient reads about this area</th><th>Weekly goals (the app uses the first few, in this order)</th><th>Caution</th><th>Doctor's change</th></tr></thead><tbody>${rows.join("\n")}</tbody></table>`;
});

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>SkinFit advice table for review</title>
<style>
body{font:13px/1.45 Calibri,Arial,sans-serif;color:#1E2A4A;margin:24px;max-width:1200px}
h1{font-size:20px;margin:0 0 6px}h2{font-size:16px;margin:26px 0 6px;border-bottom:2px solid #1E2A4A;padding-bottom:3px}
p.intro{margin:4px 0 10px}table{border-collapse:collapse;width:100%;page-break-inside:auto}
th,td{border:1px solid #b9c0dc;padding:6px 8px;vertical-align:top;text-align:left}th{background:#eef0f8}
td.lvl{width:110px}td.note{width:150px}ol{margin:0;padding-left:18px}li{margin-bottom:4px}
tr{page-break-inside:avoid}.bar{position:sticky;top:0;background:#1E2A4A;color:#fff;padding:8px 12px;margin:-24px -24px 16px;display:flex;gap:12px;align-items:center;z-index:5}
.bar button{font:inherit;padding:5px 12px;border:0;border-radius:5px;background:#fff;color:#1E2A4A;cursor:pointer}
[contenteditable]:hover{background:#fffbe6}[contenteditable]:focus{outline:2px solid #3b6ef5;background:#fffbe6}
@media print{.bar{display:none}h2{page-break-before:always}h2:first-of-type{page-break-before:avoid}}
</style></head><body>
<div class="bar"><span>Click any text to edit it. Your changes are kept in this browser.</span><button onclick="saveCopy()">Save a copy</button><button onclick="if(confirm('Remove all your changes and start again?')){localStorage.removeItem(KEY);location.reload()}">Start again</button><span id="st"></span></div>
<h1>SkinFit advice table, for the doctor to check</h1>
<p class="intro">For each of the six areas, five levels of care. The app picks the line for the level the patient's score falls in (scores run from 1, the lowest, to 100, the best), so two patients with the same area at the same level read the same advice.
Please cross out or rewrite anything that is not right in the last column. Plain habits and kinds of product only: no medicines, ingredients, brands or procedures.</p>
${sections.join("\n")}
<script>
var KEY="skinfit-advice-table-edits",cells=[].slice.call(document.querySelectorAll("[contenteditable]"));
try{var saved=JSON.parse(localStorage.getItem(KEY)||"null");if(saved&&saved.length===cells.length)cells.forEach(function(c,i){c.innerHTML=saved[i]})}catch(e){}
function keep(){try{localStorage.setItem(KEY,JSON.stringify(cells.map(function(c){return c.innerHTML})));document.getElementById("st").textContent="Saved"}catch(e){}}
document.addEventListener("input",keep);
function saveCopy(){keep();var a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["<!doctype html>"+document.documentElement.outerHTML],{type:"text/html"}));a.download="advice-table-edited.html";a.click()}
</script></body></html>`;

const out = process.argv[2];
if (!out) throw new Error("Give the file to write as the first argument.");
writeFileSync(out, html, "utf8");
console.log(`Wrote ${out}`);
