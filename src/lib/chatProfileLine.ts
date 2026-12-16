/** What the patient already told us, so kAI does not ask for it again. Pure module. */
export function chatProfileLine(user: {
  age?: number | null;
  gender?: string | null;
  skinType?: string | null;
  primaryConcern?: string | null;
  primaryGoal?: string | null;
} | null | undefined): string {
  const clean = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const known = [
    typeof user?.age === "number" && user.age > 0 ? `age ${user.age}` : "",
    clean(user?.gender) && `gender ${clean(user?.gender)}`,
    clean(user?.skinType) && `skin type they told us: ${clean(user?.skinType)}`,
    clean(user?.primaryConcern) && `main concern: ${clean(user?.primaryConcern)}`,
    clean(user?.primaryGoal) && `goal: ${clean(user?.primaryGoal)}`,
  ].filter(Boolean);
  return known.length
    ? `About this patient, from their own form (already known, never ask for these again): ${known.join("; ")}.`
    : "";
}
