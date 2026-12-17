/**
 * The clinic's advice table: for each of the six skin areas, five levels of care, and for each
 * level the sentence about it, the weekly goals and the caution. The app picks from this table
 * using the patient's own results, so two patients with the same area at the same level always
 * read the same advice. The AI never writes it.
 *
 * Higher score is better skin. Plain habits and kinds of product only: no medicine, no active
 * ingredient, no brand, no procedure, no diagnosis, and no numbers. Pure module (no database, no
 * AI): safe in the browser, the web server and the ml-worker. The doctor edits the wording here.
 */
import { pickPriorities } from "@/src/lib/report/priorities";
import type { CautionArea } from "@/src/lib/report/skinCautions";

export type Band = 1 | 2 | 3 | 4 | 5;

/** Five levels of care on the 1 to 100 scale. 1 needs the most care, 5 needs the least. */
export const SEVERITY_BANDS: ReadonlyArray<{ band: Band; label: string; from: number; to: number }> = [
  { band: 1, label: "Needs a lot of care", from: 1, to: 20 },
  { band: 2, label: "Needs care", from: 21, to: 40 },
  { band: 3, label: "Fair", from: 41, to: 60 },
  { band: 4, label: "Good", from: 61, to: 80 },
  { band: 5, label: "Very good", from: 81, to: 100 },
];

export function bandOf(score: number): Band {
  for (const b of SEVERITY_BANDS) if (score <= b.to) return b.band;
  return 5;
}

/** A weekly goal. `habit` stops two lines about the same habit appearing together. */
export type AdviceGoal = { habit: string; text: string };

export type AreaAdvice = {
  /** One sentence about this area at this level. */
  status: string;
  /** Three to five goals, most important first. */
  goals: AdviceGoal[];
  caution: string;
};

const goal = (habit: string, text: string): AdviceGoal => ({ habit, text });

/** The wording of one habit for one area, shared by the levels that use it. */
const G = {
  acne: {
    cleanse: goal("cleanse", "Wash your face gently with a mild cleanser every morning and night, and again after sweating, so oil and dirt do not clog your pores."),
    nopick: goal("nopick", "Keep your hands off pimples. Do not squeeze or pick them, as this may leave marks and spread the breakout."),
    moisturise: goal("moisturise", "Apply a light, oil-free moisturiser after washing, because dry or irritated skin may make oil and breakouts worse."),
    sunscreen: goal("sunscreen", "Wear a light, oil-free sunscreen every morning, as sun may darken the marks that pimples leave behind."),
    pillow: goal("pillow", "Change your pillow cover and wipe your phone screen twice a week, so oil and dirt do not touch your face."),
    hair: goal("hair", "Keep hair oil and styling products away from your forehead and cheeks, as they may block your pores."),
    visit: goal("visit", "Book a visit with the clinic's dermatologist this week, as breakouts at this level usually need more than home care."),
  },
  marks: {
    sunscreen: goal("sunscreen", "Wear sunscreen every morning and apply it again when you are outdoors, as sun may make acne marks last longer."),
    nopick: goal("nopick", "Do not pick at or scrub your acne marks, as rough handling may make them darker and slower to fade."),
    moisturise: goal("moisturise", "Moisturise every day, because well-hydrated skin may recover from marks more easily."),
    gentle: goal("gentle", "Wash with a gentle cleanser and pat your face dry with a soft towel, so your marks are not irritated."),
    patience: goal("patience", "Be patient, as marks may fade slowly over many months, so keep up your routine even when change is hard to see."),
    visit: goal("visit", "Ask the clinic's dermatologist about your acne marks, as marks that stay for many months usually need more than home care."),
  },
  spots: {
    sunscreen: goal("sunscreen", "Wear sunscreen every morning and apply it again after a few hours outdoors, as sun is a main reason dark spots form and deepen."),
    cover: goal("cover", "Cover up with a hat, scarf or umbrella when you are outside, mainly in the late morning and afternoon sun."),
    nopick: goal("nopick", "Do not scrub or pick at dark spots, as rough handling may make them darker."),
    moisturise: goal("moisturise", "Moisturise every day, because healthy, well-hydrated skin may cope better with sun and irritation."),
    gentle: goal("gentle", "Use only gentle products on your face, and stop any that sting, as irritation may darken your spots."),
    visit: goal("visit", "Plan a visit with the clinic's dermatologist soon, as dark spots are easier to improve when they are looked at early."),
  },
  eyes: {
    sleep: goal("sleep", "Go to bed at a fixed time and aim for seven to eight hours of sleep, as tired eyes may look darker and more hollow."),
    norub: goal("norub", "Do not rub your eyes, as rubbing may darken and thin the skin around them."),
    moisturise: goal("moisturise", "At night, dab a little moisturiser gently around your eyes with your ring finger, without pulling the skin."),
    sunglasses: goal("sunglasses", "Wear sunglasses when you are outdoors, as bright sun may darken the skin under your eyes."),
    water: goal("water", "Drink water through the day, as skin that lacks water may make dark circles look deeper."),
    screen: goal("screen", "Rest your eyes from screens every hour by looking at something far away for a minute, to ease eye strain."),
    visit: goal("visit", "Ask the clinic's dermatologist to look at your under-eye area, as hollow or dark areas usually need more than home care."),
  },
  lines: {
    sunscreen: goal("sunscreen", "Wear sunscreen every morning and apply it again when you are outdoors, as sun may deepen fine lines over time."),
    moisturise: goal("moisturise", "Moisturise every morning and night, because well-hydrated skin may make fine lines look softer."),
    smoke: goal("smoke", "Stay away from smoking and smoky rooms, as smoke may damage the skin and deepen lines."),
    sleep: goal("sleep", "Sleep on time and aim for seven to eight hours, as your skin repairs itself while you rest."),
    sunglasses: goal("sunglasses", "Wear sunglasses outdoors so you do not squint, as repeated squinting may deepen the lines around your eyes."),
    water: goal("water", "Drink water through the day, as dry skin may show fine lines more clearly."),
    visit: goal("visit", "Ask the clinic's dermatologist about your fine lines, as lines at this level usually need more than home care."),
  },
  firm: {
    sunscreen: goal("sunscreen", "Wear sunscreen every morning and apply it again when you are outdoors, as sun may break down the collagen that keeps skin firm."),
    protein: goal("protein", "Eat enough protein every day, such as dal, eggs, paneer or fish, as your skin needs it to renew its support."),
    water: goal("water", "Drink water through the day, as well-hydrated skin may look fuller and firmer."),
    smoke: goal("smoke", "Stay away from smoking and smoky rooms, as smoke may break down collagen and make skin lose firmness faster."),
    sleep: goal("sleep", "Sleep on time and aim for seven to eight hours, as your skin repairs itself while you rest."),
    crash: goal("crash", "Avoid crash diets and very fast weight loss, as they may leave your skin looking loose."),
    moisturise: goal("moisturise", "Moisturise every day, because well-hydrated skin may look smoother and feel firmer."),
    visit: goal("visit", "Ask the clinic's dermatologist about your skin's firmness, as loss of firmness usually needs more than home care."),
  },
};

const entry = (status: string, goals: AdviceGoal[], caution: string): AreaAdvice => ({ status, goals, caution });

export const ADVICE: Record<CautionArea, Record<Band, AreaAdvice>> = {
  active_acne: {
    5: entry(
      "Breakouts are an area of strength in your skin, with almost no pimples.",
      [G.acne.cleanse, G.acne.sunscreen, G.acne.moisturise, G.acne.pillow],
      "Keep washing gently morning and night. Do not start harsh new products, as they may upset skin that is clear right now."
    ),
    4: entry(
      "Breakout concerns are minimal in your current scan, with only a few small pimples.",
      [G.acne.cleanse, G.acne.nopick, G.acne.sunscreen, G.acne.moisturise],
      "Do not squeeze or pick the few pimples you have, as this may leave marks. Wash gently morning and night."
    ),
    3: entry(
      "Breakouts are the key area to focus on right now, as a fair number of pimples are present.",
      [G.acne.cleanse, G.acne.nopick, G.acne.moisturise, G.acne.pillow, G.acne.sunscreen],
      "Use a gentle cleanser morning and night, and after sweating. Do not squeeze or pick pimples, as this may leave marks."
    ),
    2: entry(
      "Breakouts are your biggest opportunity right now, as there are many pimples.",
      [G.acne.visit, G.acne.cleanse, G.acne.nopick, G.acne.moisturise, G.acne.hair],
      "Do not squeeze, pick or scrub pimples, as this may spread the breakout and leave marks. Avoid heavy creams and oils on your face."
    ),
    1: entry(
      "Breakouts are your biggest opportunity right now, as pimples are widespread.",
      [G.acne.visit, G.acne.cleanse, G.acne.nopick, G.acne.moisturise, G.acne.sunscreen],
      "Do not squeeze, pick or scrub your skin, as this may make breakouts worse and leave lasting marks. Use only gentle products until the dermatologist advises you."
    ),
  },
  acne_scar: {
    5: entry(
      "Acne marks are an area of strength in your skin, with almost none left behind.",
      [G.marks.sunscreen, G.marks.moisturise, G.marks.nopick, G.marks.gentle],
      "Wear sunscreen every morning, as sun may make any marks last longer."
    ),
    4: entry(
      "Acne mark concerns are minimal in your current scan, with a few light marks.",
      [G.marks.sunscreen, G.marks.nopick, G.marks.moisturise, G.marks.gentle],
      "Wear sunscreen every morning, as sun may make marks last longer. Do not pick pimples, as this may leave new marks."
    ),
    3: entry(
      "Acne marks are the key area to focus on right now, as a fair number of marks remain.",
      [G.marks.sunscreen, G.marks.nopick, G.marks.gentle, G.marks.moisturise, G.marks.patience],
      "Wear sunscreen every morning, as sun may make marks last longer. Do not pick or scrub them."
    ),
    2: entry(
      "Acne marks are your biggest opportunity right now, as many marks have been left behind.",
      [G.marks.sunscreen, G.marks.visit, G.marks.nopick, G.marks.gentle, G.marks.patience],
      "Wear sunscreen every morning, as sun may make marks last longer. Do not pick or scrub them."
    ),
    1: entry(
      "Acne marks are your biggest opportunity right now, as marks are widespread.",
      [G.marks.visit, G.marks.sunscreen, G.marks.nopick, G.marks.gentle, G.marks.moisturise],
      "Do not pick or scrub your marks, and keep them away from the sun, as this may make them darker and last longer. Wear sunscreen daily."
    ),
  },
  pigmentation: {
    5: entry(
      "Dark spots are an area of strength in your skin, with a clear, even tone.",
      [G.spots.sunscreen, G.spots.cover, G.spots.moisturise, G.spots.nopick],
      "Wear sunscreen every morning, as sun is the main thing that may create new dark spots."
    ),
    4: entry(
      "Dark spot concerns are minimal in your current scan, with a few light patches.",
      [G.spots.sunscreen, G.spots.cover, G.spots.nopick, G.spots.moisturise],
      "Wear sunscreen every morning and apply it again when outdoors. Do not scrub your skin, as this may darken spots."
    ),
    3: entry(
      "Dark spots are the key area to focus on right now, as some uneven tone is present.",
      [G.spots.sunscreen, G.spots.cover, G.spots.nopick, G.spots.gentle, G.spots.visit],
      "Wear sunscreen every morning and apply it again when outdoors. Avoid midday sun and hard scrubbing, which may darken spots."
    ),
    2: entry(
      "Dark spots are your biggest opportunity right now, as the uneven tone is easy to see.",
      [G.spots.sunscreen, G.spots.visit, G.spots.cover, G.spots.nopick, G.spots.gentle],
      "Wear sunscreen every morning and apply it again when outdoors. Avoid midday sun and hard scrubbing, which may darken spots."
    ),
    1: entry(
      "Dark spots are your biggest opportunity right now, as dark patches are widespread.",
      [G.spots.visit, G.spots.sunscreen, G.spots.cover, G.spots.nopick, G.spots.gentle],
      "Avoid midday sun and hard scrubbing, and wear sunscreen every morning, as sun and rubbing may darken spots further."
    ),
  },
  under_eye: {
    5: entry(
      "The under-eye area is an area of strength in your skin, with almost no dark circles.",
      [G.eyes.sleep, G.eyes.norub, G.eyes.moisturise, G.eyes.sunglasses],
      "Keep sleeping on time and avoid rubbing your eyes, as this may help keep the skin around them healthy."
    ),
    4: entry(
      "Under-eye concerns are minimal in your current scan, with only light shadows.",
      [G.eyes.sleep, G.eyes.norub, G.eyes.moisturise, G.eyes.sunglasses],
      "Sleep on time and avoid rubbing your eyes, as this may help keep the skin around them healthy."
    ),
    3: entry(
      "The under-eye area is the key area to focus on right now, as dark circles are noticeable.",
      [G.eyes.sleep, G.eyes.norub, G.eyes.water, G.eyes.moisturise, G.eyes.sunglasses],
      "Sleep on time, apply moisturiser gently around the eyes, and avoid rubbing them."
    ),
    2: entry(
      "The under-eye area is your biggest opportunity right now, as the dark circles are clear.",
      [G.eyes.sleep, G.eyes.norub, G.eyes.water, G.eyes.visit, G.eyes.screen],
      "Sleep on time, apply moisturiser gently around the eyes, and avoid rubbing them."
    ),
    1: entry(
      "The under-eye area is your biggest opportunity right now, as the dark circles are deep.",
      [G.eyes.visit, G.eyes.sleep, G.eyes.norub, G.eyes.water, G.eyes.moisturise],
      "Do not rub or press around your eyes, and do not try new products there until the dermatologist has looked at the area."
    ),
  },
  wrinkles: {
    5: entry(
      "Fine lines are an area of strength in your skin, with smooth skin and almost no lines.",
      [G.lines.sunscreen, G.lines.moisturise, G.lines.sleep, G.lines.sunglasses],
      "Wear sunscreen every morning, as sun is the main thing that may bring fine lines earlier."
    ),
    4: entry(
      "Fine line concerns are minimal in your current scan, and the lines are light.",
      [G.lines.sunscreen, G.lines.moisturise, G.lines.sunglasses, G.lines.water],
      "Wear sunscreen every morning and moisturise daily. Avoid long hours in the sun without cover."
    ),
    3: entry(
      "Fine lines are the key area to focus on right now, as a fair number of lines are visible.",
      [G.lines.sunscreen, G.lines.moisturise, G.lines.sunglasses, G.lines.smoke, G.lines.sleep],
      "Use a moisturiser daily and sunscreen every morning. Avoid long hours in the sun without cover."
    ),
    2: entry(
      "Fine lines are your biggest opportunity right now, as many lines are visible.",
      [G.lines.sunscreen, G.lines.moisturise, G.lines.visit, G.lines.sunglasses, G.lines.smoke],
      "Use a moisturiser daily and sunscreen every morning. Avoid long hours in the sun without cover."
    ),
    1: entry(
      "Fine lines are your biggest opportunity right now, as the lines are deep.",
      [G.lines.visit, G.lines.sunscreen, G.lines.moisturise, G.lines.smoke, G.lines.sunglasses],
      "Avoid long hours in the sun without cover and do not smoke, as both may deepen lines further. Moisturise daily."
    ),
  },
  sagging_volume: {
    5: entry(
      "Firmness is an area of strength in your skin, with very little sagging.",
      [G.firm.sunscreen, G.firm.water, G.firm.sleep, G.firm.protein],
      "Wear sunscreen daily, drink enough water and avoid smoking, as these may help your skin stay firm for longer."
    ),
    4: entry(
      "Firmness concerns are minimal in your current scan, with only slight sagging.",
      [G.firm.sunscreen, G.firm.water, G.firm.protein, G.firm.smoke],
      "Wear sunscreen daily, drink enough water and avoid smoking, as these may help your skin stay firm for longer."
    ),
    3: entry(
      "Firmness is the key area to focus on right now, as some sagging is present.",
      [G.firm.sunscreen, G.firm.protein, G.firm.water, G.firm.sleep, G.firm.moisturise],
      "Wear sunscreen daily, drink enough water and avoid smoking, as these may help your skin stay firm for longer."
    ),
    2: entry(
      "Firmness is your biggest opportunity right now, as the sagging is clear.",
      [G.firm.sunscreen, G.firm.protein, G.firm.visit, G.firm.smoke, G.firm.crash],
      "Wear sunscreen daily, drink enough water and avoid smoking, as these may help your skin stay firm for longer."
    ),
    1: entry(
      "Firmness is your biggest opportunity right now, as the sagging is marked.",
      [G.firm.visit, G.firm.sunscreen, G.firm.protein, G.firm.smoke, G.firm.crash],
      "Wear sunscreen daily, avoid smoking and avoid crash diets, as these may make your skin lose firmness faster."
    ),
  },
};

export const adviceFor = (area: CautionArea, score: number): AreaAdvice => ADVICE[area][bandOf(score)];

/** The caution for one area at the level its score falls in. */
export const cautionFor = (area: CautionArea, score: number): string => adviceFor(area, score).caution;

/** Patients below this age never have wrinkles put to them as a problem. */
const WRINKLE_AGE = 35;
/** The value used for fine lines below that age: always read as good, whatever the reading. */
const YOUNG_WRINKLE_VALUE = 100;

const NO_STRENGTH = "No area stands out yet as an area of strength, and steady daily care may help build one.";
const ALL_GOOD = "No area needs urgent care right now, so keep up your routine to keep your skin this way.";

/** "Breakouts", "Breakouts and dark spots": the first name capitalised, the rest in lower case. */
function nameList(areas: CautionArea[], startOfSentence = true): string {
  const names = areas.map((a, i) => (i === 0 && startOfSentence ? AREA_PHRASE[a].noun : AREA_PHRASE[a].noun.toLowerCase()));
  return names.join(" and ");
}

/** One friendly sentence for the areas that look good. */
export function goodLine(areas: CautionArea[], scoreOf: (a: CautionArea) => number): string {
  const many = areas.length > 1;
  if (areas.every((a) => bandOf(scoreOf(a)) >= 5)) {
    return `Good news: ${nameList(areas, false)} ${many || AREA_PHRASE[areas[0]!].verb === "are" ? "are" : "is"} ${many ? "areas" : "an area"} of strength in your skin.`;
  }
  const verb = many || AREA_PHRASE[areas[0]!].verb === "are" ? "look" : "looks";
  return `Good news: ${nameList(areas, false)} ${verb} good, and concerns are minimal in your current scan.`;
}

/** One sentence for the areas that need care. */
export function careLine(areas: CautionArea[], scoreOf: (a: CautionArea) => number): string {
  const many = areas.length > 1;
  const verb = many || AREA_PHRASE[areas[0]!].verb === "are" ? "are" : "is";
  if (bandOf(scoreOf(areas[0]!)) <= 2) {
    return `${nameList(areas)} ${verb} your biggest ${many ? "opportunities" : "opportunity"} right now.`;
  }
  return `${nameList(areas)} ${verb} the key ${many ? "areas" : "area"} to focus on right now.`;
}

export const MAX_GOALS = 4;

/**
 * Four goals, one per habit: two for the first priority, then one each for the next two, then more
 * for the first priority if anything is left over. The same results always give the same goals.
 */
export function pickGoals(order: Array<{ area: CautionArea; score: number }>): string[] {
  const lists = order.map((o) => adviceFor(o.area, o.score).goals);
  const used = new Set<string>();
  const out: string[] = [];
  const take = (from: number, count: number) => {
    for (const g of lists[from] ?? []) {
      if (count <= 0 || out.length >= MAX_GOALS) return;
      if (used.has(g.habit)) continue;
      used.add(g.habit);
      out.push(g.text);
      count -= 1;
    }
  };
  take(0, 2);
  take(1, 1);
  take(2, 1);
  for (let i = 0; i < lists.length; i += 1) take(i, MAX_GOALS);
  return out;
}

/** How an area is named at the start of a sentence, and whether it takes "is" or "are". */
export const AREA_PHRASE: Record<CautionArea, { noun: string; verb: "is" | "are" }> = {
  active_acne: { noun: "Breakouts", verb: "are" },
  acne_scar: { noun: "Acne marks", verb: "are" },
  pigmentation: { noun: "Dark spots", verb: "are" },
  under_eye: { noun: "The under-eye area", verb: "is" },
  wrinkles: { noun: "Fine lines", verb: "are" },
  sagging_volume: { noun: "Firmness", verb: "is" },
};

/** The report's own keys for the six areas, mapped to the table's. */
export const REPORT_KEY_TO_AREA: Record<string, CautionArea> = {
  active_acne: "active_acne",
  acne_scars: "acne_scar",
  pigmentation: "pigmentation",
  under_eye: "under_eye",
  wrinkles: "wrinkles",
  sagging_volume: "sagging_volume",
};

export const GOOD_HEADLINE = "Your skin looks good, so keep your routine going.";
export const headlineFor = (area: CautionArea, score: number): string =>
  bandOf(score) >= 4
    ? GOOD_HEADLINE
    : `${AREA_PHRASE[area].noun} ${AREA_PHRASE[area].verb} the key area to focus on this week.`;

/**
 * The note under each score: the table's sentence for that area at that level. Areas the table
 * does not cover get no note. Fine lines read as good below 35, as everywhere else.
 */
export function findingsFor(rows: Array<{ key: string; score100: number }>, age: unknown): Record<string, string> {
  const young = typeof age === "number" && age > 0 && age < WRINKLE_AGE;
  const out: Record<string, string> = {};
  for (const r of rows) {
    const area = REPORT_KEY_TO_AREA[r.key];
    if (!area || !Number.isFinite(r.score100)) continue;
    out[r.key] = adviceFor(area, young && area === "wrinkles" ? YOUNG_WRINKLE_VALUE : r.score100).status;
  }
  return out;
}

export type Advice = {
  /** The report's headline: the first priority, or that the skin looks good. */
  headline: string;
  /** Top three areas, most important first. */
  priorities: CautionArea[];
  doingWell: string;
  needsAttention: string;
  /** Three or four goals, one per line. */
  goals: string;
  caution: string;
};

export type AdviceInput = {
  /** Higher is better skin. */
  values: Partial<Record<string, unknown>> | null | undefined;
  concern: unknown;
  age: unknown;
  /** Areas whose wording is written elsewhere, so no sentence is made for them. They still get goals. */
  fixedAreas?: readonly CautionArea[];
};

/**
 * Everything the "at a glance" card says as advice, chosen by code from the table above. Null when
 * there are no scores to choose from.
 */
export function buildAdvice(input: AdviceInput): Advice | null {
  const young = typeof input.age === "number" && input.age > 0 && input.age < WRINKLE_AGE;
  const raw = input.values ?? {};
  const values: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) if (typeof v === "number" && Number.isFinite(v)) values[k] = v;
  if (young && "wrinkles" in values) values.wrinkles = YOUNG_WRINKLE_VALUE;

  const priorities = pickPriorities(values, input.concern, young ? ["wrinkles"] : []);
  if (!priorities.length) return null;
  const fixed = input.fixedAreas ?? [];
  const scoreOf = (a: CautionArea) => values[a] as number;

  const care = priorities.filter((a) => bandOf(scoreOf(a)) <= 3 && !fixed.includes(a)).slice(0, 2);
  const good = (Object.keys(values) as CautionArea[])
    .filter((a) => a in ADVICE && bandOf(values[a]!) >= 4 && !fixed.includes(a) && !care.includes(a))
    .sort((a, b) => values[b]! - values[a]!)
    .slice(0, 2);

  const lowestBand = bandOf(scoreOf(priorities[0]!));
  return {
    headline: headlineFor(priorities[0]!, scoreOf(priorities[0]!)),
    priorities,
    doingWell: good.length ? goodLine(good, scoreOf) : NO_STRENGTH,
    needsAttention: care.length
      ? careLine(care, scoreOf)
      : lowestBand >= 4 && !fixed.length
        ? ALL_GOOD
        : "",
    goals: pickGoals(priorities.map((a) => ({ area: a, score: scoreOf(a) }))).join("\n"),
    caution: cautionFor(priorities[0]!, scoreOf(priorities[0]!)),
  };
}
