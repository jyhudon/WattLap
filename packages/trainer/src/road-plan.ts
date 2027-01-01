/** The slope and watts the trainer follows: the workout's own values with soft changes between parts. */
import type { CourseSample } from "@wattlap/course-model";

/** The change starts this long before the workout's own change */
const LEAD_S = 2;
const SETTLE_S = 9;

export interface PlanPoint {
  roadPct: number;
  targetW: number;
  part: number;
  settling: boolean;
}

/** Weighted average with a triangle 2 x half - 1 seconds long that looks `ahead` seconds forward */
function soften(values: number[], half: number, ahead: number): number[] {
  const last = values.length - 1;
  return values.map((_, i) => {
    let sum = 0;
    for (let k = 0; k < 2 * half - 1; k++) {
      sum += (half - Math.abs(half - 1 - k)) * values[Math.max(0, Math.min(last, i + ahead - k))]!;
    }
    return sum / (half * half);
  });
}

export function planRoad(samples: CourseSample[]): (second: number) => PlanPoint {
  const logs = soften(samples.map((s) => Math.log(Math.max(30, s.targetW))), 4, LEAD_S);
  const roads = soften(samples.map((s) => s.gradientPct), 6, 5);
  const parts: number[] = [];
  const starts: number[] = [0];
  let reference = samples[0]?.targetW ?? 0;
  for (let i = 0; i < samples.length; i++) {
    const w = samples[i]!.targetW;
    if (Math.abs(Math.log(Math.max(30, w) / Math.max(30, reference))) > 0.1) {
      starts.push(i);
      reference = w;
    }
  }
  let p = 0;
  for (let i = 0; i < samples.length; i++) {
    while (p + 1 < starts.length && i >= starts[p + 1]! - LEAD_S) p++;
    parts.push(p);
  }
  return (second) => {
    const at = Math.max(0, Math.min(samples.length - 1, second));
    const i = Math.floor(at);
    const j = Math.min(samples.length - 1, i + 1);
    const mix = (v: number[]) => v[i]! + (v[j]! - v[i]!) * (at - i);
    return {
      roadPct: mix(roads),
      targetW: Math.exp(mix(logs)),
      part: parts[i]!,
      settling: i < starts[parts[i]!]! + SETTLE_S - LEAD_S,
    };
  };
}
