/**
 * Reports written before the two areas were joined into one sentence can call both "the key area to
 * focus on". Only the first keeps that wording; the next one "also needs care". Pure.
 */
export function oneKeyArea(text: string): string {
  let seen = false;
  return text.replace(/\b(is|are) the key areas? to focus on right now\b/g, (said, verb: string) => {
    if (!seen) {
      seen = true;
      return said;
    }
    return verb === "are" ? "also need care" : "also needs care";
  });
}
