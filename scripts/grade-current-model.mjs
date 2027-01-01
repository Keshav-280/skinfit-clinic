// How well does the model we already run agree with the hand grades from /grading?
// Runs inside the web container. Photos go only to our own ml-inference service.
//   cd /opt/skinfit/docker && sudo docker compose exec -T web node --input-type=module - 5 < ../scripts/grade-current-model.mjs
// First word: how many unscored photos to score now (0 = only print the comparison).
// Scores are kept in grade_model_scores, so a later run carries on where this one stopped.
import { createRequire } from "node:module";

const GRADES = ["A", "B", "C", "D"];
const mean = (...v) => {
  const ok = v.filter((x) => typeof x === "number");
  return ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null;
};
const CONCERNS = {
  acne: (s) => mean(s.active_acne),
  pigmentation: (s) => mean(s.pigmentation_model ?? s.pigmentation),
  under_eye: (s) => mean(s.under_eye),
  ageing: (s) => mean(s.wrinkle_severity ?? s.wrinkles, s.sagging_volume),
  scars: (s) => mean(s.acne_scars),
};

/** Three score cut-offs, in order, that leave the fewest grade steps of error. */
export function fitCuts(items) {
  const sorted = [...items].sort((a, b) => a.score - b.score);
  const groups = [];
  for (const it of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.score === it.score) last.grades.push(it.grade);
    else groups.push({ score: it.score, grades: [it.grade] });
  }
  const back = [];
  let cost = [0, 0, 0, 0];
  groups.forEach((group, i) => {
    let best = 0;
    const next = [], from = [];
    for (let g = 0; g < 4; g++) {
      if (i && cost[g] < cost[best]) best = g;
      from[g] = i ? best : g;
      next[g] = (i ? cost[best] : 0) + group.grades.reduce((sum, t) => sum + Math.abs(g - t), 0);
    }
    cost = next;
    back.push(from);
  });
  const given = [];
  let g = cost.indexOf(Math.min(...cost));
  for (let i = groups.length - 1; i >= 0; i--) {
    given[i] = g;
    g = back[i][g];
  }
  const cuts = [Infinity, Infinity, Infinity];
  for (let level = 1; level < 4; level++) {
    const i = given.findIndex((x) => x >= level);
    if (i >= 0) cuts[level - 1] = i ? (groups[i - 1].score + groups[i].score) / 2 : -Infinity;
  }
  return cuts;
}
export const gradeFor = (score, cuts) => cuts.filter((c) => score > c).length;

function ranks(values) {
  const order = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j < order.length && order[j][0] === order[i][0]) j++;
    for (let k = i; k < j; k++) out[order[k][1]] = (i + j - 1) / 2;
    i = j;
  }
  return out;
}
/** Rank correlation: 1 = the model orders faces as the grader does, 0 = no relation. */
export function rankMatch(a, b) {
  const x = ranks(a), y = ranks(b), mx = mean(...x), my = mean(...y);
  let top = 0, dx = 0, dy = 0;
  x.forEach((v, i) => {
    top += (v - mx) * (y[i] - my);
    dx += (v - mx) ** 2;
    dy += (y[i] - my) ** 2;
  });
  return dx && dy ? top / Math.sqrt(dx * dy) : 0;
}

/** Five rounds: cut-offs are learned on four fifths of the people and tested on the rest. */
export function crossCheck(items) {
  const people = [...new Set(items.map((i) => i.person))].sort();
  const fold = new Map(people.map((p, i) => [p, i % 5]));
  const total = { n: 0, same: 0, near: 0, missed: 0, severe: 0, baseSame: 0, baseNear: 0 };
  for (let k = 0; k < 5; k++) {
    const train = items.filter((i) => fold.get(i.person) !== k);
    const test = items.filter((i) => fold.get(i.person) === k);
    if (!train.length) continue;
    const cuts = fitCuts(train);
    const counts = [0, 1, 2, 3].map((g) => train.filter((i) => i.grade === g).length);
    const common = counts.indexOf(Math.max(...counts));
    for (const t of test) {
      const said = gradeFor(t.score, cuts);
      total.n++;
      if (said === t.grade) total.same++;
      if (Math.abs(said - t.grade) <= 1) total.near++;
      if (common === t.grade) total.baseSame++;
      if (Math.abs(common - t.grade) <= 1) total.baseNear++;
      if (t.grade === 3) {
        total.severe++;
        if (said <= 1) total.missed++;
      }
    }
  }
  return total;
}

function report(marks, scores, people) {
  const graders = new Map();
  for (const m of marks) {
    if (m.grader === "visionai" || m.grader.endsWith("aireview")) continue;
    if (!graders.has(m.grader)) graders.set(m.grader, []);
    graders.get(m.grader).push(m);
  }
  if (!graders.size) return console.log("\nNo hand grades found.");
  for (const [grader, list] of graders) {
    console.log(`\nGrader "${grader}": ${list.length} photos graded, ${list.filter((m) => scores.has(m.photo_id)).length} of them scored by the model.`);
    console.log("concern       photos  A/B/C/D          exact  (guess)  within1  (guess)  D as A/B  order");
    for (const [concern, read] of Object.entries(CONCERNS)) {
      const items = [];
      for (const m of list) {
        const grade = GRADES.indexOf(m.marks?.[concern]);
        const score = scores.has(m.photo_id) ? read(scores.get(m.photo_id)) : null;
        if (grade >= 0 && score !== null) items.push({ score, grade, person: people.get(m.photo_id) ?? m.photo_id });
      }
      if (!items.length) {
        console.log(`${concern.padEnd(14)}0`);
        continue;
      }
      const r = crossCheck(items);
      const pc = (x) => (r.n ? Math.round((100 * x) / r.n) + "%" : "-");
      const spread = [0, 1, 2, 3].map((g) => items.filter((i) => i.grade === g).length).join("/");
      console.log(
        concern.padEnd(14) + String(items.length).padEnd(8) + spread.padEnd(17) + pc(r.same).padEnd(7) + pc(r.baseSame).padEnd(9) +
          pc(r.near).padEnd(9) + pc(r.baseNear).padEnd(9) + (r.severe ? `${r.missed} of ${r.severe}` : "-").padEnd(10) +
          rankMatch(items.map((i) => i.score), items.map((i) => i.grade)).toFixed(2)
      );
    }
  }
  console.log("\n(guess) = always answering the most common grade. order = 1 ranks faces like the grader, 0 = no relation.");
}

async function main() {
  const wanted = Math.max(0, Math.min(500, Number(process.argv[2] ?? 5) || 0));
  const { Pool } = createRequire(process.cwd() + "/server.js")("pg");
  const url = process.env.LOCAL_POSTGRES_URL || process.env.AWS_RDS_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("No database address in the environment.");
  const pool = new Pool({ connectionString: url, ...(/\.rds\.amazonaws\.com/i.test(url) ? { ssl: { rejectUnauthorized: false } } : {}) });
  const query = async (text, params) => (await pool.query(text, params)).rows;
  try {
    await query("CREATE TABLE IF NOT EXISTS grade_model_scores (photo_id text PRIMARY KEY, scores jsonb NOT NULL, scored_at timestamptz NOT NULL DEFAULT now())");
    const todo = wanted
      ? await query("SELECT p.id FROM grade_photos p WHERE EXISTS (SELECT 1 FROM grade_marks m WHERE m.photo_id = p.id) AND NOT EXISTS (SELECT 1 FROM grade_model_scores s WHERE s.photo_id = p.id) ORDER BY p.id LIMIT $1", [wanted])
      : [];
    const service = (process.env.FACE_ANALYSIS_SERVICE_URL || "http://ml-inference:8765").replace(/\/$/, "");
    const key = (process.env.FACE_ANALYSIS_SERVICE_SECRET || process.env.FACE_ANALYSIS_API_KEY || "").trim();
    let done = 0, failures = 0;
    for (const { id } of todo) {
      const [photo] = await query("SELECT data FROM grade_photos WHERE id = $1", [id]);
      const started = Date.now();
      try {
        const form = new FormData();
        form.append("image", new Blob([photo.data], { type: "image/jpeg" }), id + ".jpg");
        const res = await fetch(service + "/analyze", { method: "POST", body: form, headers: key ? { "X-API-Key": key } : {}, signal: AbortSignal.timeout(180_000) });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.ok || !body.modelFeatureScores) throw new Error(body?.detail || body?.error || "The model service answered " + res.status);
        await query("INSERT INTO grade_model_scores (photo_id, scores) VALUES ($1, $2::jsonb) ON CONFLICT (photo_id) DO NOTHING", [id, JSON.stringify(body.modelFeatureScores)]);
        done++;
        failures = 0;
        console.log(`${done}/${todo.length}  ${Math.round((Date.now() - started) / 1000)} s`);
        // A breather, so app scans are not kept waiting behind this job.
        await new Promise((r) => setTimeout(r, 2000));
      } catch (e) {
        console.log(`Photo ${id} failed: ${e.message}`);
        if (++failures === 3) {
          console.log("Three failures in a row, stopping.");
          break;
        }
      }
    }
    const scores = new Map((await query("SELECT photo_id, scores FROM grade_model_scores")).map((r) => [r.photo_id, r.scores]));
    const first = scores.values().next().value;
    if (first) console.log("\nScores the model returns: " + Object.keys(first).join(", "));
    const people = new Map(
      (await query("SELECT p.id, COALESCE(s.user_id::text, p.id) AS person FROM grade_photos p LEFT JOIN scans s ON p.origin = 'scan ' || s.id::text")).map((r) => [r.id, r.person])
    );
    report(await query("SELECT photo_id, grader, marks FROM grade_marks"), scores, people);
  } finally {
    await pool.end();
  }
}

if (!process.env.GRADE_MODEL_TEST) await main();
