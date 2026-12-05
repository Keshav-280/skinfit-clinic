/**
 * Second half of scripts/monitor.sh. Runs inside the ml-worker (or web) container, which has the
 * mail settings, the database and the AI key. Reads the server's own checks from MONITOR_HOST,
 * adds scan and AI checks, emails when something breaks or recovers, and prints the new state.
 * Only state goes to stdout.
 */

const EXPECTED_SERVICES = [
  "postgres",
  "redis",
  "web",
  "ml-worker",
  "ml-inference",
  "acne-detector",
  "spot-detector",
];
/** A check must fail this many runs in a row before it is reported (a deploy restarts things). */
const FAILS_BEFORE_ALERT = 2;

function hostProblems(host) {
  const problems = {};
  if (String(host.site) !== "200") {
    problems.site = `The website is not answering (got ${host.site || "no reply"}).`;
  }
  const running = new Set(String(host.services || "").split(/\s+/).filter(Boolean));
  const down = EXPECTED_SERVICES.filter((s) => !running.has(s));
  if (down.length) problems.services = `Not running on the server: ${down.join(", ")}.`;
  if (Number(host.disk) >= 90) problems.disk = `The server disk is ${host.disk}% full.`;
  if (!(Number(host.backupAgeMin) >= 0 && Number(host.backupAgeMin) <= 26 * 60)) {
    problems.backup = "There is no database backup from the last 26 hours.";
  }
  return problems;
}

/**
 * previous: { key: { fails, alerted, text } }. `unknown` keys could not be checked this run and
 * are carried over untouched, so a failed check is never reported as a recovery.
 */
function decide(previous, problems, unknown = []) {
  const state = {};
  const broke = [];
  const recovered = [];
  for (const [key, text] of Object.entries(problems)) {
    const before = previous[key] || { fails: 0, alerted: false };
    const now = { fails: before.fails + 1, alerted: before.alerted, text };
    if (!now.alerted && now.fails >= FAILS_BEFORE_ALERT) broke.push(key);
    state[key] = now;
  }
  for (const [key, before] of Object.entries(previous)) {
    if (key in problems) continue;
    if (unknown.includes(key)) state[key] = before;
    else if (before.alerted) recovered.push({ key, text: before.text });
  }
  return { state, broke, recovered };
}

async function scanProblems() {
  const { Client } = require("pg");
  const client = new Client({
    connectionString: process.env.LOCAL_POSTGRES_URL || process.env.DATABASE_URL,
    connectionTimeoutMillis: 10_000,
  });
  await client.connect();
  try {
    const { rows } = await client.query(
      `SELECT count(*) FILTER (WHERE status IN ('pending','processing')
                AND created_at < now() - interval '15 minutes')::int AS stuck,
              count(*) FILTER (WHERE status = 'failed'
                AND updated_at > now() - interval '1 hour')::int AS failed
       FROM scan_jobs WHERE created_at > now() - interval '24 hours'`
    );
    const { stuck, failed } = rows[0];
    if (stuck > 0) return { scans: `${stuck} scan(s) have been waiting over 15 minutes to finish.` };
    if (failed >= 3) return { scans: `${failed} scans failed in the last hour.` };
    return {};
  } finally {
    await client.end();
  }
}

/** A one-word request. Only "no credit" and "key refused" count; other errors are not judged. */
async function aiProblem() {
  const key = (process.env.OPENAI_API_KEY || "").trim();
  if (!key) return { checked: false };
  const base = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      max_tokens: 1,
      messages: [{ role: "user", content: "ok" }],
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (res.ok) return { checked: true };
  const body = await res.text();
  if (body.includes("insufficient_quota")) {
    return { checked: true, text: "OpenAI credit is used up: kAI chat and reports cannot be written." };
  }
  if (res.status === 401) return { checked: true, text: "OpenAI refused the server's key." };
  return { checked: false };
}

/** Rupees left below which phone sign-in codes are about to stop (a code cost Rs 7 on 5 Dec 2026). */
const SMS_MIN_BALANCE = 200;

/** `body` is the Fast2SMS wallet reply. */
function smsVerdict(status, body) {
  const balance = Number.parseFloat(body && body.wallet);
  if (body && String(body.return) === "true" && Number.isFinite(balance)) {
    if (balance >= SMS_MIN_BALANCE) return { checked: true };
    return {
      checked: true,
      text: `Fast2SMS balance is Rs ${Math.floor(balance)}: phone sign-in codes stop when it runs out. Recharge it.`,
    };
  }
  if (status === 401 || (body && Number(body.status_code) === 412)) {
    return { checked: true, text: "Fast2SMS refused the server's key: phone sign-in codes cannot be sent." };
  }
  return { checked: false };
}

/** Reads the wallet only; no message is sent and nothing is charged. */
async function smsProblem() {
  if ((process.env.SMS_PROVIDER || "").trim().toLowerCase() !== "fast2sms") return { checked: true };
  const key = (process.env.FAST2SMS_API_KEY || "").trim();
  if (!key) return { checked: true, text: "The Fast2SMS key is missing: phone sign-in is off." };
  const res = await fetch("https://www.fast2sms.com/dev/wallet", {
    method: "POST",
    headers: { authorization: key },
    signal: AbortSignal.timeout(20_000),
  });
  return smsVerdict(res.status, await res.json().catch(() => null));
}

async function send(subject, lines) {
  const nodemailer = require("nodemailer");
  const port = Number(process.env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465 || process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD || process.env.SMTP_PASS,
    },
  });
  await transport.sendMail({
    from: process.env.SMTP_FROM,
    to: process.env.ALERT_EMAIL,
    subject,
    text: lines.join("\n"),
  });
}

async function main() {
  if (process.env.MONITOR_TEST === "1") {
    await send("SkinFit server alerts: test", [
      "This is a test. Alerts from the SkinFit server will arrive from this address.",
    ]);
    console.error("test alert sent");
    return;
  }

  const previous = JSON.parse(process.env.MONITOR_STATE || "{}");
  const problems = hostProblems(JSON.parse(process.env.MONITOR_HOST));
  const unknown = [];
  try {
    Object.assign(problems, await scanProblems());
  } catch (e) {
    unknown.push("scans");
    problems.database = `The database cannot be reached (${e.message}).`;
  }
  try {
    const ai = await aiProblem();
    if (ai.text) problems.openai = ai.text;
    else if (!ai.checked) unknown.push("openai");
  } catch {
    unknown.push("openai");
  }
  try {
    const sms = await smsProblem();
    if (sms.text) problems.sms = sms.text;
    else if (!sms.checked) unknown.push("sms");
  } catch {
    unknown.push("sms");
  }

  const { state, broke, recovered } = decide(previous, problems, unknown);
  if (broke.length || recovered.length) {
    const lines = [];
    if (broke.length) lines.push("Needs attention:", ...broke.map((k) => `- ${state[k].text}`), "");
    if (recovered.length) {
      lines.push("Back to normal:", ...recovered.map((r) => `- Was: ${r.text}`), "");
    }
    lines.push(`Checked ${new Date().toISOString()}`);
    try {
      await send(
        broke.length ? "SkinFit server: something needs attention" : "SkinFit server: back to normal",
        lines
      );
      for (const k of broke) state[k].alerted = true;
      console.error(`alert sent: broke=${broke.join(",")} recovered=${recovered.map((r) => r.key).join(",")}`);
    } catch (e) {
      // Not sent: keep the old record so the next run tries again.
      for (const r of recovered) state[r.key] = previous[r.key];
      console.error(`alert could not be sent: ${e.message}`);
    }
  }
  process.stdout.write(JSON.stringify(state));
}

module.exports = { decide, hostProblems, smsVerdict };

if (process.env.MONITOR_HOST || process.env.MONITOR_TEST) {
  main().catch((e) => {
    console.error(`monitor failed: ${e.message}`);
    process.exitCode = 1;
  });
}
