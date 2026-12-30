/** Started once with the web server: looks every minute for new scans to grade, when staff have switched that on. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  setInterval(() => {
    import("@/src/lib/aiGrade/store")
      .then((m) => m.sweep())
      .catch((e) => console.error("[ai grade]", e instanceof Error ? e.message : e));
  }, 60_000).unref();
}
