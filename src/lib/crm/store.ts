import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/src/db";
import { ensureCrmSchema } from "@/src/lib/crm/schema";
import {
  newRecordProblem,
  isCollection,
  type CrmCollection,
  type CrmCounter,
  type CrmOp,
} from "@/src/lib/crm/rules";

type Row = Record<string, unknown>;
const IMPORTED_FLAG = "__imported";

export type CrmRecord = { id: string; v: number; data: Record<string, unknown> };
export type CrmChange = { c: string; id: string; v: number; seq: number; deleted: boolean; data: Record<string, unknown> };

export type CrmResult =
  | { c: string; id: string; status: "ok"; v: number }
  | { c: string; id: string; status: "conflict"; v: number; deleted: boolean; data: Record<string, unknown> | null }
  | { c: string; id: string; status: "rejected"; message: string };

async function rows(query: ReturnType<typeof sql>): Promise<Row[]> {
  const res = await db.execute(query);
  return (res.rows ?? []) as Row[];
}

/** Everything the screen needs when it opens. */
export async function crmBootstrap(): Promise<{
  imported: boolean;
  cursor: number;
  counters: Record<string, number>;
  collections: Record<string, CrmRecord[]>;
}> {
  await ensureCrmSchema();
  // Read the cursor first: anything written while we read the rest is delivered again by the next poll.
  const [cur] = await rows(sql`SELECT COALESCE(max(seq), 0)::bigint AS cursor FROM crm_records`);
  const counterRows = await rows(sql`SELECT name, value::bigint AS value FROM crm_counters`);
  const imported = counterRows.some((r) => r.name === IMPORTED_FLAG);
  const counters: Record<string, number> = {};
  for (const r of counterRows) if (!String(r.name).startsWith("__")) counters[String(r.name)] = Number(r.value);
  const data = await rows(sql`SELECT collection, id, data, version FROM crm_records WHERE deleted = false`);
  const collections: Record<string, CrmRecord[]> = {};
  for (const r of data) {
    const c = String(r.collection);
    (collections[c] ||= []).push({ id: String(r.id), v: Number(r.version), data: r.data as Record<string, unknown> });
  }
  return { imported, cursor: Number(cur?.cursor ?? 0), counters, collections };
}

/** Records changed after `since` (including deleted ones), oldest first. */
export async function crmChanges(since: number): Promise<{ cursor: number; more: boolean; changes: CrmChange[]; counters: Record<string, number> }> {
  await ensureCrmSchema();
  const LIMIT = 2000;
  const data = await rows(
    sql`SELECT collection, id, data, version, seq::bigint AS seq, deleted FROM crm_records WHERE seq > ${since} ORDER BY seq ASC LIMIT ${LIMIT}`
  );
  const changes: CrmChange[] = data.map((r) => ({
    c: String(r.collection),
    id: String(r.id),
    v: Number(r.version),
    seq: Number(r.seq),
    deleted: r.deleted === true,
    data: r.deleted === true ? {} : (r.data as Record<string, unknown>),
  }));
  const counterRows = await rows(sql`SELECT name, value::bigint AS value FROM crm_counters`);
  const counters: Record<string, number> = {};
  for (const r of counterRows) if (!String(r.name).startsWith("__")) counters[String(r.name)] = Number(r.value);
  const cursor = changes.length ? changes[changes.length - 1].seq : since;
  return { cursor, more: changes.length >= LIMIT, changes, counters };
}

async function currentRow(c: string, id: string): Promise<Row | undefined> {
  const [r] = await rows(sql`SELECT data, version, deleted FROM crm_records WHERE collection = ${c} AND id = ${id}`);
  return r;
}

async function conflictFor(c: string, id: string): Promise<CrmResult> {
  const cur = await currentRow(c, id);
  if (!cur) return { c, id, status: "conflict", v: 0, deleted: true, data: null };
  const deleted = cur.deleted === true;
  return { c, id, status: "conflict", v: Number(cur.version), deleted, data: deleted ? null : (cur.data as Record<string, unknown>) };
}

/** Applies changes one at a time. A change is refused when the record moved on since the screen loaded it. */
export async function crmApplyOps(ops: CrmOp[], userId: string): Promise<CrmResult[]> {
  await ensureCrmSchema();
  const results: CrmResult[] = [];
  for (const op of ops) {
    const { c, id } = op;
    if (op.op === "put") {
      const json = JSON.stringify({ ...op.data, id });
      if (op.baseVersion === 0) {
        const problem = newRecordProblem(c, op.data);
        if (problem) { results.push({ c, id, status: "rejected", message: problem }); continue; }
        // NOT EXISTS keeps this a plain "create only if new"; ON CONFLICT covers two people creating the same id at once
        const ins = await rows(sql`INSERT INTO crm_records (collection, id, data, version, seq, updated_by)
          SELECT ${c}, ${id}, ${json}::jsonb, 1, nextval('crm_seq'), ${userId}::uuid
          WHERE NOT EXISTS (SELECT 1 FROM crm_records WHERE collection = ${c} AND id = ${id})
          ON CONFLICT (collection, id) DO NOTHING RETURNING version`);
        results.push(ins[0] ? { c, id, status: "ok", v: Number(ins[0].version) } : await conflictFor(c, id));
      } else {
        const upd = await rows(sql`UPDATE crm_records SET data = ${json}::jsonb, version = version + 1, seq = nextval('crm_seq'),
          deleted = false, updated_by = ${userId}::uuid, updated_at = now()
          WHERE collection = ${c} AND id = ${id} AND version = ${op.baseVersion} RETURNING version`);
        results.push(upd[0] ? { c, id, status: "ok", v: Number(upd[0].version) } : await conflictFor(c, id));
      }
    } else {
      const del = await rows(sql`UPDATE crm_records SET data = '{}'::jsonb, deleted = true, version = version + 1, seq = nextval('crm_seq'),
        updated_by = ${userId}::uuid, updated_at = now()
        WHERE collection = ${c} AND id = ${id} AND version = ${op.baseVersion} AND deleted = false RETURNING version`);
      if (del[0]) results.push({ c, id, status: "ok", v: Number(del[0].version) });
      else {
        const cur = await currentRow(c, id);
        // already gone: nothing to do
        results.push(!cur || cur.deleted === true ? { c, id, status: "ok", v: cur ? Number(cur.version) : 0 } : await conflictFor(c, id));
      }
    }
  }
  return results;
}

/** Next number for client / invoice / purchase. One shared counter, so two people never get the same number. */
export async function crmNextNumber(name: CrmCounter): Promise<number> {
  await ensureCrmSchema();
  const [r] = await rows(sql`INSERT INTO crm_counters (name, value) VALUES (${name}, 1)
    ON CONFLICT (name) DO UPDATE SET value = crm_counters.value + 1 RETURNING value::bigint AS value`);
  return Number(r?.value ?? 0);
}

/** One-time copy of the old data. Refused once the import has been finished. */
export async function crmImportChunk(c: CrmCollection, records: Record<string, unknown>[], userId: string): Promise<{ stored: number } | { error: string }> {
  await ensureCrmSchema();
  const [flag] = await rows(sql`SELECT 1 AS x FROM crm_counters WHERE name = ${IMPORTED_FLAG}`);
  if (flag) return { error: "The data has already been imported." };
  const clean = records.filter((r) => r && typeof r === "object" && typeof r.id === "string");
  if (!clean.length) return { stored: 0 };
  const values = clean.map(
    (r) => sql`(${c}, ${String(r.id)}, ${JSON.stringify(r)}::jsonb, 1, nextval('crm_seq'), ${userId}::uuid)`
  );
  await db.execute(sql`INSERT INTO crm_records (collection, id, data, version, seq, updated_by) VALUES ${sql.join(values, sql`, `)}
    ON CONFLICT (collection, id) DO NOTHING`);
  return { stored: clean.length };
}

export async function crmFinishImport(counters: Partial<Record<CrmCounter, number>>): Promise<{ ok: true } | { error: string }> {
  await ensureCrmSchema();
  const [flag] = await rows(sql`SELECT 1 AS x FROM crm_counters WHERE name = ${IMPORTED_FLAG}`);
  if (flag) return { error: "The data has already been imported." };
  for (const [name, value] of Object.entries(counters)) {
    if (!Number.isFinite(value)) continue;
    await db.execute(sql`INSERT INTO crm_counters (name, value) VALUES (${name}, ${Math.floor(Number(value))})
      ON CONFLICT (name) DO UPDATE SET value = GREATEST(crm_counters.value, EXCLUDED.value)`);
  }
  await db.execute(sql`INSERT INTO crm_counters (name, value) VALUES (${IMPORTED_FLAG}, 1) ON CONFLICT (name) DO NOTHING`);
  return { ok: true };
}

export { isCollection };
