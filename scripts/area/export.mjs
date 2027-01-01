// Step 1 of 3, in the web container: print one JSON line per hand-graded photo.
// Nothing is written to disk and nothing in the database is changed. See run.sh.
import { createRequire } from "node:module";

const limit = Math.max(1, Math.min(1000, Number(process.env.AREA_LIMIT) || 1000));
const { Pool } = createRequire(process.cwd() + "/server.js")("pg");
const url = process.env.LOCAL_POSTGRES_URL || process.env.AWS_RDS_URL || process.env.DATABASE_URL;
if (!url) throw new Error("No database address in the environment.");
const pool = new Pool({ connectionString: url, ...(/\.rds\.amazonaws\.com/i.test(url) ? { ssl: { rejectUnauthorized: false } } : {}) });
const query = async (text, params) => (await pool.query(text, params)).rows;

try {
  const [top] = await query("SELECT grader FROM grade_marks WHERE grader <> 'visionai' AND grader NOT LIKE '%aireview' GROUP BY grader ORDER BY count(*) DESC LIMIT 1");
  if (!top) throw new Error("No hand grades found.");
  const rows = await query(
    `SELECT p.id, COALESCE(s.user_id::text, p.id) AS person, m.marks, c.scores
     FROM grade_photos p
     JOIN grade_marks m ON m.photo_id = p.id AND m.grader = $1
     LEFT JOIN grade_model_scores c ON c.photo_id = p.id
     LEFT JOIN scans s ON p.origin = 'scan ' || s.id::text
     ORDER BY p.id LIMIT $2`,
    [top.grader, limit]
  );
  console.error(`Grader "${top.grader}": ${rows.length} photos.`);
  for (const r of rows) {
    const [photo] = await query("SELECT data FROM grade_photos WHERE id = $1", [r.id]);
    const line = JSON.stringify({ id: r.id, person: r.person, marks: r.marks, scores: r.scores, photo: photo.data.toString("base64") }) + "\n";
    if (!process.stdout.write(line)) await new Promise((done) => process.stdout.once("drain", done));
  }
} finally {
  await pool.end();
}
