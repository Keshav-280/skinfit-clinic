// Test: how closely does a vision AI grade the photos, compared with people?
// Runs inside the web container, which already has the database and the OpenAI key:
//   cd /opt/skinfit/docker && sudo docker compose exec -T web node --input-type=module - 20 < ../scripts/grade-ai.mjs
// First word: how many new photos to grade (0 = only print the comparison).
// Add "all" to include patients' photos; without it only the public ACNE04 photos are sent to OpenAI.
// The AI's grades are saved under the name "visionai", so a second run carries on where the first stopped.
import { createRequire } from "node:module";

const AI = "visionai";
const CONCERNS = ["acne", "pigmentation", "under_eye", "ageing", "scars"];
const ORDER = { A: 0, B: 1, C: 2, D: 3 };
const RULES = `You grade one face photo for a skin clinic in India. Give each concern a grade: A none, B mild, C moderate, D severe.
Use X when the photo cannot show that concern (the area is hidden, covered, turned away or too blurred). Do not guess.
acne: active acne only (comedones, pustules, nodules). The acne chart's grades 1, 2, 3 and 4 are B, C, D and D; clear skin is A.
pigmentation: colour, depth and spread; one dense patch can raise the grade. Dark or red marks left by acne do NOT count here, they count under acne and scars.
under_eye: count the signs present: pigmentation, hollowness, wrinkles or looseness, puffiness or bags. None is A, one is B, two or a structural change is C, three or more is D.
ageing (wrinkles and volume): A or B firm skin with lines only on expression; C lines that stay at rest, noticeable midface volume loss, jawline less defined; D deep fixed lines, marked volume loss, no defined jawline.
scars: acne scars by how many, how deep and how widespread.
Answer with JSON only: {"acne":"A","pigmentation":"A","under_eye":"A","ageing":"A","scars":"A"}`;

const [countArg = "10", scope = ""] = process.argv.slice(2);
const wanted = Math.max(0, Math.min(250, Number(countArg) || 0));
const everyone = scope === "all";

const { Pool } = createRequire(process.cwd() + "/server.js")("pg");
const url = process.env.LOCAL_POSTGRES_URL || process.env.AWS_RDS_URL || process.env.DATABASE_URL;
if (!url) throw new Error("No database address in the environment.");
const pool = new Pool({ connectionString: url, ...(/\.rds\.amazonaws\.com/i.test(url) ? { ssl: { rejectUnauthorized: false } } : {}) });
const query = async (text, params) => (await pool.query(text, params)).rows;
const picture = (data, detail) => ({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + Buffer.from(data).toString("base64"), detail } });

async function grade(photo, charts, model) {
  const content = [{ type: "text", text: "Grading charts and examples first, then the photo to grade." }];
  for (const c of charts) content.push({ type: "text", text: "Reference: " + c.key }, picture(c.data, "low"));
  content.push({ type: "text", text: "THE PHOTO TO GRADE:" }, picture(photo.data, "high"));
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model, response_format: { type: "json_object" }, messages: [{ role: "system", content: RULES }, { role: "user", content }] }),
    signal: AbortSignal.timeout(120_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message || "OpenAI answered " + res.status);
  const answer = JSON.parse(body.choices[0].message.content);
  const marks = {};
  for (const c of CONCERNS) if (answer[c] in ORDER || answer[c] === "X") marks[c] = answer[c];
  if (!Object.keys(marks).length) throw new Error("The answer had no grades.");
  return { marks, tokens: body.usage?.total_tokens ?? 0 };
}

function compare(rows) {
  const by = new Map();
  for (const r of rows) {
    if (!by.has(r.grader)) by.set(r.grader, new Map());
    by.get(r.grader).set(r.photo_id, r.marks);
  }
  const ai = by.get(AI);
  if (!ai) return console.log("\nThe AI has not graded anything yet.");
  const people = [...by.keys()].filter((g) => g !== AI);
  if (!people.length) return console.log("\nNo person has graded yet. Grade some photos at /grading, then run this with 0.");
  for (const person of people) {
    console.log(`\nAI compared with "${person}"`);
    console.log("concern        photos   same grade   within one   D seen as A or B");
    for (const c of CONCERNS) {
      let n = 0, same = 0, near = 0, severe = 0, missed = 0;
      for (const [id, mine] of by.get(person)) {
        const a = ORDER[ai.get(id)?.[c]], h = ORDER[mine[c]];
        if (a === undefined || h === undefined) continue;
        n++;
        if (a === h) same++;
        if (Math.abs(a - h) <= 1) near++;
        if (h === 3) { severe++; if (a <= 1) missed++; }
      }
      const pc = (x) => (n ? Math.round((100 * x) / n) + "%" : "-");
      console.log(`${c.padEnd(15)}${String(n).padEnd(9)}${pc(same).padEnd(13)}${pc(near).padEnd(13)}${severe ? missed + " of " + severe : "-"}`);
    }
  }
}

try {
  if (wanted) {
    if (!process.env.OPENAI_API_KEY) throw new Error("No OpenAI key in the environment.");
    const model = process.env.OPENAI_REVIEW_MODEL || "gpt-5.4";
    const only = everyone ? "" : "AND p.origin LIKE '%levle%'";
    const todo = await query(`SELECT p.id FROM grade_photos p WHERE NOT EXISTS (SELECT 1 FROM grade_marks m WHERE m.photo_id = p.id AND m.grader = $1) ${only} ORDER BY p.id LIMIT $2`, [AI, wanted]);
    const charts = await query("SELECT key, data FROM grade_charts ORDER BY key");
    console.log(`Grading ${todo.length} photos with ${model}, ${charts.length} reference pictures, ${everyone ? "including patients' photos" : "public photos only"}.`);
    let tokens = 0, done = 0, failures = 0;
    for (const { id } of todo) {
      const [photo] = await query("SELECT data FROM grade_photos WHERE id = $1", [id]);
      try {
        const result = await grade(photo, charts, model);
        await query("INSERT INTO grade_marks (photo_id, grader, marks) VALUES ($1, $2, $3::jsonb) ON CONFLICT (photo_id, grader) DO UPDATE SET marks = EXCLUDED.marks, graded_at = now()", [id, AI, JSON.stringify(result.marks)]);
        tokens += result.tokens;
        done++;
        failures = 0;
        console.log(`${done}/${todo.length}  ${CONCERNS.map((c) => c + " " + (result.marks[c] ?? "-")).join("  ")}`);
      } catch (e) {
        console.log(`Photo ${id} failed: ${e.message}`);
        if (++failures === 3) { console.log("Three failures in a row, stopping."); break; }
      }
    }
    console.log(`\nDone: ${done} graded. Tokens used: ${tokens}${done ? `, about ${Math.round(tokens / done)} a photo` : ""}.`);
  }
  compare(await query("SELECT photo_id, grader, marks FROM grade_marks"));
} finally {
  await pool.end();
}
