/**
 * Grades from close views of face areas: the last layer trained by scripts/area, applied to the numbers
 * the face analysis service returns for each crop. Pure.
 */
export type AreaLayer = { head: string; areas: string[]; mu: number[]; sd: number[]; w: number[]; bias: number; cuts: number[] };
export type AreaModel = { concerns: Record<string, AreaLayer>; unseen?: Record<string, Record<string, number>> };
export type CropNumbers = Record<string, Record<string, number[]>>;
export type AreaGrades = Partial<Record<string, number>>;

/** Both sides of the face are averaged. */
const PAIRS = ["cheek", "eye"];

function featuresFor(numbers: CropNumbers, layer: AreaLayer): number[] | null {
  const out: number[] = [];
  for (const area of layer.areas) {
    const names = PAIRS.includes(area) ? [area + "_r", area + "_l"] : [area];
    for (const key of ["mean", layer.head]) {
      const parts = names.map((n) => numbers[n]?.[key]);
      if (parts.some((p) => !p)) return null;
      for (let i = 0; i < parts[0]!.length; i++) out.push(parts.reduce((sum, p) => sum + p![i]!, 0) / parts.length);
    }
  }
  return out;
}

/** 0 to 3 (A to D) for each concern the model has a layer for. */
export function areaGrades(numbers: CropNumbers, model: AreaModel): AreaGrades {
  const out: AreaGrades = {};
  for (const [concern, layer] of Object.entries(model.concerns)) {
    const x = featuresFor(numbers, layer);
    if (!x || x.length !== layer.w.length) continue;
    const scale = Math.sqrt(x.length);
    let score = layer.bias;
    for (let i = 0; i < x.length; i++) score += ((x[i]! - layer.mu[i]!) / layer.sd[i]! / scale) * layer.w[i]!;
    out[concern] = layer.cuts.filter((c) => score > c).length;
  }
  return out;
}
