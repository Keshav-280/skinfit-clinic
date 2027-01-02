import { oneKeyArea } from "./oneKeyArea";

/**
 * One plain line about the main area to improve, drawn from the clinic's recorded explanations
 * (dr-ruby-transcripts). AWAITING THE DOCTOR'S APPROVAL. General wording with "can", as a photo does not
 * show why a particular person has something. Pure.
 */
const ABOUT: Array<[RegExp, string]> = [
  [/\bacne marks\b/i, "Dark marks left by pimples usually fade gradually."],
  [/\b(breakouts?|active acne)\b/i, "Oily skin with open pores can be more likely to get pimples."],
  [/\b(dark spots|pigmentation)\b/i, "Sun is one of the most common causes. Hormones, old pimples and products that irritate the skin can also cause it."],
  [/\bunder-eye\b/i, "Dark circles can come from colour, a hollow that casts a shadow, fine lines or puffiness."],
  [/\bfine lines\b/i, "Lines first show when you smile. Later they can stay even when your face is at rest."],
  [/\bfirmness\b/i, "With age the face slowly loses volume, and the cheeks and jawline can look less defined."],
];

/** The line for whichever area the text names first, or "" when it names none. */
export function goodToKnow(areasToImprove: string): string {
  let best: { at: number; line: string } | null = null;
  for (const [words, line] of ABOUT) {
    const at = areasToImprove.search(words);
    if (at >= 0 && (!best || at < best.at)) best = { at, line };
  }
  return best?.line ?? "";
}

type Line = { label: string; text: string };

/** The glance lines as they are shown on screen and in the PDF. */
export function glanceLines(lines: Line[]): Line[] {
  const already = lines.some((l) => l.label === "Good to Know");
  return lines.flatMap((l) => {
    const shown = { label: l.label, text: oneKeyArea(l.text) };
    const about = !already && l.label === "Areas to Improve" ? goodToKnow(l.text) : "";
    return about ? [shown, { label: "Good to Know", text: about }] : [shown];
  });
}
