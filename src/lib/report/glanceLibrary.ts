/**
 * "At a glance" written from the A to D grades: one fixed set of lines for every concern at every
 * grade, combined around the patient's main focus. No AI writes any of it. Wording is drawn from the
 * advice table (adviceLibrary.ts) and the clinic's recorded explanations, and AWAITS THE DOCTOR'S
 * APPROVAL. The first look uses it. Pure module.
 */
import { CONCERNS, type Marks } from "@/src/lib/grading/rules";
import { concernArea } from "@/src/lib/report/priorities";
import type { ReportGlance } from "@/src/lib/report/reportGlance";
import { EARLY_PIGMENTATION_LINE, UNDER_EYE_LINE } from "@/src/lib/scanReview/firstLookRules";

export type Concern = "acne" | "pigmentation" | "under_eye" | "ageing" | "scars";
export type Letter = "A" | "B" | "C" | "D";

/** `habit` stops two goals about the same habit appearing together, or a goal repeating the caution. */
type Goal = { habit: string; text: string };
export type Entry = {
  /** A and B: a clause that can be joined into "The good news is that ... and ...". */
  praise?: string;
  /** As the main thing to work on. */
  first: string;
  /** As the second thing, worded to follow a first sentence. */
  also?: string;
  goals: Goal[];
  caution: string;
  /** The habit the caution already covers, so no goal says it again. */
  covers: string;
};

const goal = (habit: string, text: string): Goal => ({ habit, text });
const fine = (praise: string, first: string, goals: Goal[], covers: string, caution: string): Entry => ({ praise, first, goals, covers, caution });
const care = (first: string, also: string, goals: Goal[], covers: string, caution: string): Entry => ({ first, also, goals, covers, caution });

const G = {
  cleanse: goal("cleanse", "Wash your face gently with a mild cleanser every morning and night, and again after sweating."),
  nopick: goal("nopick", "Keep your hands off your face, especially any pimples."),
  oilfree: goal("moisturise", "Apply a light, oil-free moisturiser after washing, as dry or irritated skin may make breakouts worse."),
  pillow: goal("pillow", "Change your pillow cover and wipe your phone screen twice a week."),
  hair: goal("hair", "Keep hair oil and styling products away from your forehead and cheeks, as they may block pores."),
  sunscreen: goal("sunscreen", "Wear sunscreen every morning and apply it again when you are outdoors."),
  cover: goal("cover", "Cover up with a hat, scarf or umbrella when you are out in the late morning and afternoon sun."),
  gentle: goal("gentle", "Use only gentle products on your face, and stop any that sting or scrub."),
  moisturise: goal("moisturise", "Moisturise every day, as well-hydrated skin may look smoother and recover more easily."),
  sleep: goal("sleep", "Go to bed at a fixed time and aim for seven to eight hours of sleep."),
  norub: goal("norub", "Do not rub your eyes, as rubbing may darken and thin the skin around them."),
  eyecream: goal("moisturise", "At night, dab a little moisturiser gently around your eyes with your ring finger."),
  sunglasses: goal("sunglasses", "Wear sunglasses outdoors, as bright sun and squinting may affect the skin around your eyes."),
  water: goal("water", "Drink water through the day, so your skin is less likely to look dry and dull."),
  protein: goal("protein", "Eat enough protein every day, such as dal, eggs, paneer or fish, to help your skin renew its support."),
  smoke: goal("smoke", "Stay away from smoking and smoky rooms, as smoke may make skin age faster."),
  visit: goal("visit", "Book a visit with the clinic's dermatologist, so we can plan the right care for you."),
};

export const LIBRARY: Record<Concern, { goodToKnow: string; byGrade: Record<Letter, Entry> }> = {
  acne: {
    goodToKnow: "Oily skin with open pores tends to get pimples more easily.",
    byGrade: {
      A: fine("your skin is clear of active breakouts", "Your skin is clear right now, so the aim is simply to keep it that way.", [G.cleanse, G.oilfree, G.sunscreen], "new", "Go slow with new products, as they can upset skin that is calm."),
      B: fine("breakouts are very mild", "There is only a little to tidy up, mainly the odd pimple.", [G.cleanse, G.nopick, G.oilfree], "nopick", "Try not to squeeze the odd pimple, as that is how marks begin."),
      C: care("Let's start with your breakouts, which need some care right now.", "The breakouts need some care too.", [G.cleanse, G.pillow, G.oilfree, G.visit, G.hair], "nopick", "Please don't squeeze or scrub the pimples, as that can spread them and leave marks."),
      D: care("Your breakouts are what we should deal with first, and it's best not to wait.", "The breakouts need proper attention as well.", [G.visit, G.cleanse, G.hair, G.oilfree], "gentle", "Until a dermatologist has seen your skin, keep things gentle and avoid squeezing or scrubbing."),
    },
  },
  pigmentation: {
    goodToKnow: "Sun is one of the most common reasons for dark spots. Hormones, old pimples and irritating products can play a part too.",
    byGrade: {
      A: fine("your skin tone looks nicely even", "Your skin tone is even, and daily sunscreen will help hold it there.", [G.sunscreen, G.cover, G.moisturise], "sunscreen", "Don't drop your sunscreen on cloudy days, as the sun still reaches your skin."),
      B: fine("there are only a few light spots", "A few light spots are the main thing to watch.", [G.sunscreen, G.cover, G.gentle], "gentle", "Avoid hard scrubbing, as it can make spots darker."),
      C: care("Let's work on the dark spots and uneven tone first.", "We'd also like to even out the dark spots.", [G.sunscreen, G.cover, G.visit, G.gentle], "gentle", "Go easy on scrubs and midday sun, as both can darken the spots."),
      D: care("The dark spots and uneven tone are where your skin needs the most help right now.", "The dark spots need real attention too.", [G.visit, G.sunscreen, G.cover, G.gentle], "new", "Please don't try lightening creams on your own before a dermatologist has seen your skin."),
    },
  },
  under_eye: {
    goodToKnow: "Tired-looking eyes can come from colour, a hollow that casts a shadow, fine lines or puffiness.",
    byGrade: {
      A: fine("the area under your eyes looks fresh", "Your under-eyes look fresh, so just keep resting them well.", [G.sleep, G.norub, G.eyecream], "norub", "Be kind to this skin and try not to rub your eyes."),
      B: fine("your under-eyes are doing well overall", "A little care under the eyes is all that is needed.", [G.sleep, G.sunglasses, G.eyecream], "norub", "Try not to rub your eyes, even when they feel tired."),
      C: care("Let's pay some attention to the area under your eyes.", "Your under-eyes could use some care as well.", [G.sleep, G.eyecream, G.sunglasses, G.visit], "norub", "Don't rub or press around your eyes, and apply anything there very lightly."),
      D: care("The area under your eyes is what we should look at most closely.", "Your under-eyes need a closer look too.", [G.visit, G.sleep, G.eyecream], "new", "Hold off on new eye products until a dermatologist has looked at the area."),
    },
  },
  ageing: {
    goodToKnow: "Lines usually show first when you smile. Later they can stay at rest, and cheeks and jawline can look less full.",
    byGrade: {
      A: fine("your skin looks firm and smooth", "Your skin looks firm and smooth, and good habits now will help it stay so.", [G.sunscreen, G.water, G.sleep], "sunscreen", "Keep up sun protection, as sun can bring lines on early."),
      B: fine("firmness and lines are in good shape", "There are only early signs of lines to keep an eye on.", [G.sunscreen, G.moisturise, G.protein], "sun", "Avoid long hours in the sun without cover."),
      C: care("Let's focus on firmness and the lines that are starting to stay.", "It's also a good time to start supporting your skin's firmness.", [G.sunscreen, G.moisturise, G.protein, G.visit, G.smoke], "crash", "Avoid crash diets, as losing weight very fast can make skin look loose."),
      D: care("Lines and loss of firmness are the main things we should address.", "Firmness and lines need attention as well.", [G.visit, G.sunscreen, G.protein, G.smoke], "crash", "Avoid crash diets and long hours in bare sun, as both can make this worse."),
    },
  },
  scars: {
    goodToKnow: "Flat marks from pimples often fade with time. Scars that change the skin's surface usually need care at a clinic.",
    byGrade: {
      A: fine("your skin texture looks smooth", "Your skin texture is smooth, so the aim is to avoid any new scars.", [G.gentle, G.sunscreen, G.moisturise], "nopick", "If a pimple comes up, leave it alone, as squeezing is how scars often start."),
      B: fine("the acne scarring is light", "There is some light scarring that we can keep an eye on.", [G.gentle, G.sunscreen, G.moisturise], "nopick", "Try not to pick at pimples, so no new scars form."),
      C: care("Let's talk about the acne scars, as these won't shift much with home care alone.", "The acne scars are worth treating too.", [G.visit, G.sunscreen, G.gentle, G.moisturise], "gentle", "Please don't try scrubs or needling at home, as they can make scars worse."),
      D: care("The acne scars are the main thing we'd like to help you with, and they are best treated at the clinic.", "The acne scars need a proper treatment plan as well.", [G.visit, G.sunscreen, G.gentle, G.moisturise], "new", "Skip home tools and harsh products on the scars, and let a dermatologist guide you first."),
    },
  },
};

/** Two concerns that a doctor would speak about together. */
const TOGETHER: Record<string, string> = {
  "acne+scars": "Let's calm the breakouts first, which also helps stop new scars, and then work on the scars already there.",
  "scars+acne": "Let's work on your acne scars, and settle the breakouts alongside so that no new ones form.",
};

export const NO_STRENGTH = "We'll build this up step by step, and small daily habits will make a real difference.";
export const NOTHING_URGENT = "Nothing needs urgent care right now, so carry on with what you're doing.";
const WRINKLE_AGE = 35;
const MAX_GOALS = 4;

/** The patient's app answers, mapped to the graded concerns. */
const CHOSEN: Record<string, Concern> = { acne: "acne", pigmentation: "pigmentation", under_eye: "under_eye", ageing: "ageing" };

export type Glance = {
  focus: Concern[];
  lines: Array<{ label: string; text: string }>;
};

/**
 * Which lines a patient reads. Main focus: their own concern if it is B or worse, otherwise the worst
 * grade. Second focus: the next worst, only if C or D. Below 35, lines and firmness are never put
 * forward as a problem. The same grades and answers always give the same text. Null with no grades.
 */
export function pickGlance(marks: Marks, profile: { concerns?: string[]; age?: number | null } = {}): Glance | null {
  const young = typeof profile.age === "number" && profile.age > 0 && profile.age < WRINKLE_AGE;
  const graded = CONCERNS.flatMap(([key]) => {
    const letter = marks[key];
    const level = "ABCD".indexOf(letter ?? "-");
    return level < 0 ? [] : [{ key: key as Concern, level, letter: letter as Letter }];
  });
  if (!graded.length) return null;
  // under 30, the clinic's own wording replaces the usual sentence for these two
  const under30 = typeof profile.age === "number" && profile.age > 0 && profile.age < 30;
  const fixed: Array<{ key: Concern; line: string }> = [];
  if (under30 && marks.pigmentation === "B") fixed.push({ key: "pigmentation", line: EARLY_PIGMENTATION_LINE });
  if (under30 && (marks.under_eye === "C" || marks.under_eye === "D")) fixed.push({ key: "under_eye", line: UNDER_EYE_LINE });
  const isFixed = (k: Concern) => fixed.some((f) => f.key === k);
  const chosen = (profile.concerns ?? []).map((c) => CHOSEN[c]).filter(Boolean);
  const rank = (k: Concern) => (chosen.includes(k) ? chosen.indexOf(k) : chosen.length);
  const care = graded
    .filter((g) => !(young && g.key === "ageing"))
    .sort((a, b) => b.level - a.level || rank(a.key) - rank(b.key));
  const own = care.filter((g) => g.level >= 1 && chosen.includes(g.key)).sort((a, b) => rank(a.key) - rank(b.key))[0];
  const main = own ?? care.find((g) => g.level >= 1) ?? care[0]!;
  const second = care.find((g) => g.key !== main.key && g.level >= 2);
  const focus = [main, second].filter((g): g is typeof main => Boolean(g));
  const at = (g: typeof main) => LIBRARY[g.key].byGrade[g.letter];

  const good = graded.filter((g) => g.level <= 1 && !focus.includes(g) && !isFixed(g.key)).sort((a, b) => a.level - b.level).slice(0, 2);
  const improve = focus.filter((g) => g.level >= 2);

  const used = new Set<string>();
  const goals: string[] = [];
  const take = (from: typeof main, count: number) => {
    for (const g of at(from).goals) {
      if (!count || goals.length >= MAX_GOALS) return;
      if (used.has(g.habit) || g.habit === at(main).covers) continue;
      used.add(g.habit);
      goals.push(g.text);
      count--;
    }
  };
  take(main, second ? 3 : MAX_GOALS);
  if (second) take(second, 1);
  for (const f of focus) take(f, MAX_GOALS);

  const praise = good.map((g) => at(g).praise!);
  const rest = improve.filter((g) => !isFixed(g.key));
  const said = rest.length > 1
    ? TOGETHER[`${rest[0]!.key}+${rest[1]!.key}`] ?? `${at(rest[0]!).first} ${at(rest[1]!).also}`
    : rest.length
      ? at(rest[0]!).first
      : main.level === 1 && !isFixed(main.key)
        ? at(main).first
        : fixed.length ? "" : NOTHING_URGENT;
  const toImprove = [said, ...fixed.map((f) => f.line)].filter(Boolean).join(" ");

  return {
    focus: focus.map((f) => f.key),
    lines: [
      { label: "What Looks Good", text: praise.length ? `The good news is that ${praise.join(", and ")}.` : NO_STRENGTH },
      { label: "Areas to Improve", text: toImprove },
      ...(main.level >= 1 ? [{ label: "Good to Know", text: LIBRARY[main.key].goodToKnow }] : []),
      { label: "Weekly Skin Goals", text: goals.join("\n") },
      { label: "Skin Care Cautions", text: at(main).caution },
    ],
  };
}

const AREA_TO_CHOICE: Record<string, string> = { active_acne: "acne", pigmentation: "pigmentation", under_eye: "under_eye", wrinkles: "ageing", sagging_volume: "ageing" };

/** The first look's At a glance: the library's lines under the fixed greeting. */
export function gradeGlance(
  marks: Marks,
  patient: { name?: string | null; age?: number | null; concerns?: string[]; primaryConcern?: string | null }
): ReportGlance | null {
  const area = concernArea(patient.primaryConcern);
  const picked = pickGlance(marks, { age: patient.age, concerns: [...(patient.concerns ?? []), ...(area && AREA_TO_CHOICE[area] ? [AREA_TO_CHOICE[area]] : [])] });
  if (!picked) return null;
  const first = patient.name?.trim().split(/\s+/)[0] ?? "";
  const hello = /^[\p{L}'-]{1,24}$/u.test(first) ? `Hi ${first}, this` : "This";
  return { intro: `${hello} is a first look from kAI. The clinic's dermatologist will confirm it in a detailed review.`, lines: picked.lines };
}
