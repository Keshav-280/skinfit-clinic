// Last step when saving, in the web container: keep the trained layers in the database. See run.sh.
import { createRequire } from "node:module";

let text = "";
for await (const chunk of process.stdin) text += chunk;
const model = JSON.parse(text.trim().split("\n").pop() || "null");
const names = Object.keys(model?.concerns ?? {});
if (!names.length) throw new Error("No trained layers arrived, so nothing was saved. See the messages above.");
const { Pool } = createRequire(process.cwd() + "/server.js")("pg");
const url = process.env.LOCAL_POSTGRES_URL || process.env.AWS_RDS_URL || process.env.DATABASE_URL;
const pool = new Pool({ connectionString: url, ...(/\.rds\.amazonaws\.com/i.test(url) ? { ssl: { rejectUnauthorized: false } } : {}) });
try {
  await pool.query("CREATE TABLE IF NOT EXISTS grade_area_model (id serial PRIMARY KEY, model jsonb NOT NULL, trained_at timestamptz NOT NULL DEFAULT now())");
  await pool.query("INSERT INTO grade_area_model (model) VALUES ($1::jsonb)", [JSON.stringify(model)]);
  console.log(`Saved the layers for: ${names.join(", ")}.`);
} finally {
  await pool.end();
}
