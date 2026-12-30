import "server-only";
import { sql } from "drizzle-orm";
import webpush, { type PushSubscription } from "web-push";
import { db } from "@/src/db";
import { pushAddress } from "@/src/lib/wa/pushRules";

/** Alerts to staff phones and computers, also when Kaiceo is closed (web push). */

let ready: Promise<unknown> | null = null;
const ensure = () =>
  (ready ??= (async () => {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS wa_push (endpoint text PRIMARY KEY, sub jsonb NOT NULL, user_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS wa_push_sent (tag text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS wa_push_keys (id integer PRIMARY KEY, public_key text NOT NULL, private_key text NOT NULL)`);
  })().catch((e) => {
    ready = null;
    throw e;
  }));

/** The server's own key pair, made once and kept in the database so nobody has to set it up. */
async function keys(): Promise<{ publicKey: string; privateKey: string }> {
  await ensure();
  const read = async () => (await db.execute(sql`SELECT public_key, private_key FROM wa_push_keys WHERE id = 1`)).rows[0] as Record<string, unknown> | undefined;
  let r = await read();
  if (!r) {
    const k = webpush.generateVAPIDKeys();
    await db.execute(sql`INSERT INTO wa_push_keys (id, public_key, private_key) VALUES (1, ${k.publicKey}, ${k.privateKey}) ON CONFLICT (id) DO NOTHING`);
    r = await read();
  }
  return { publicKey: String(r!.public_key), privateKey: String(r!.private_key) };
}

export async function pushPublicKey(): Promise<string> {
  return (await keys()).publicKey;
}

export async function addDevice(sub: PushSubscription, userId: string): Promise<boolean> {
  if (!sub || !pushAddress(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return false;
  await ensure();
  await db.execute(sql`INSERT INTO wa_push (endpoint, sub, user_id) VALUES (${sub.endpoint}, ${JSON.stringify(sub)}::jsonb, ${userId})
    ON CONFLICT (endpoint) DO UPDATE SET sub = EXCLUDED.sub, user_id = EXCLUDED.user_id`);
  return true;
}

/**
 * Sends one alert to every registered device. The same tag is not repeated within five minutes.
 * Never throws: an alert must not stop a message or a lead from being saved.
 */
export async function pushStaff(title: string, body: string, tag: string, url: string): Promise<number> {
  try {
    await ensure();
    const due = await db.execute(sql`INSERT INTO wa_push_sent (tag, at) VALUES (${tag}, now())
      ON CONFLICT (tag) DO UPDATE SET at = now() WHERE wa_push_sent.at < now() - interval '5 minutes' RETURNING tag`);
    if (!due.rows.length) return 0;
    const devices = (await db.execute(sql`SELECT endpoint, sub FROM wa_push LIMIT 200`)).rows as Array<{ endpoint: string; sub: PushSubscription }>;
    if (!devices.length) return 0;
    const k = await keys();
    const payload = JSON.stringify({ title, body, tag, url });
    const results = await Promise.all(
      devices.map(async (d) => {
        try {
          await webpush.sendNotification(d.sub, payload, { TTL: 3600, timeout: 10_000, vapidDetails: { subject: "https://my.skinfitwellness.in", publicKey: k.publicKey, privateKey: k.privateKey } });
          return 1;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          // the browser dropped this device
          if (code === 404 || code === 410) await db.execute(sql`DELETE FROM wa_push WHERE endpoint = ${d.endpoint}`);
          return 0;
        }
      })
    );
    return results.reduce((a: number, b) => a + b, 0);
  } catch (e) {
    console.error("[wa push]", e instanceof Error ? e.message : e);
    return 0;
  }
}
