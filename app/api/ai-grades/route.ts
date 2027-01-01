import { after, NextResponse } from "next/server";
import { compareOverview, gradeScan, instantOverview, overview, readAreas, saveStaff, setAuto, setPhotoSet, sweep, ungraded } from "@/src/lib/aiGrade/store";
import { crmGuard, noStore, staffName } from "@/src/lib/crm/guard";
import { cleanMarks } from "@/src/lib/grading/rules";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  const q = new URL(request.url).searchParams;
  if (q.get("view") === "compare") return NextResponse.json(await compareOverview(Number(q.get("page")) || 0, q.get("gaps") === "1"), { headers: noStore });
  if (q.get("view") === "instant") {
    const data = await instantOverview();
    const pending = data.items.filter((i) => i.areasPending).map((i) => i.key);
    if (pending.length) after(() => readAreas(pending).catch((e) => console.error("[instant grade]", e)));
    return NextResponse.json(data, { headers: noStore });
  }
  return NextResponse.json(await overview(q.get("view") === "scans" ? "scans" : "set", q.get("done") === "1"), { headers: noStore });
}

/** Switch automatic grading, grade recent scans, or save the grade staff give the same scan. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (b.action === "auto") {
    await setAuto(b.on === true);
    return NextResponse.json({ ok: true });
  }
  if (b.action === "set") {
    await setPhotoSet(b.on === true);
    if (b.on === true) after(() => sweep().catch((e) => console.error("[ai grade]", e)));
    return NextResponse.json({ ok: true });
  }
  if (b.action === "recent") {
    // at most ten at a time, as each one costs money
    const keys = await ungraded(10);
    after(async () => {
      for (const key of keys) await gradeScan(key).catch((e) => console.error("[ai grade]", e));
    });
    return NextResponse.json({ ok: true, count: keys.length });
  }
  if (b.action === "staff" && typeof b.key === "string") {
    const ok = await saveStaff(b.key, cleanMarks(b.marks), await staffName(g.userId));
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ error: "BAD_REQUEST" }, { status: 400 });
}
