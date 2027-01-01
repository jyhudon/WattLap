/**
 * The efforts that end with a shout on the radio. The player and the race story
 * both use this, so a shout and an ordinary message never want the same moment.
 */
import type { CourseSample } from "./types.js";

export interface HardEffort {
  startS: number;
  /** Exclusive */
  endS: number;
  /** Average planned watts divided by threshold */
  intensity: number;
}

/** Harder than this share of threshold */
export const HARD_SHARE = 1.1;
/** A shorter dip does not end the effort */
const MAX_DIP_S = 3;
const MIN_EFFORT_S = 12;
/** The shout comes this long before the end */
export const SHOUT_BEFORE_END_S = 10;

export function hardEfforts(samples: Pick<CourseSample, "targetW">[], cp: number): HardEffort[] {
  const spans: Array<[number, number]> = [];
  samples.forEach(({ targetW }, s) => {
    if (targetW <= cp * HARD_SHARE) return;
    const last = spans.at(-1);
    if (last && s - last[1] < MAX_DIP_S) last[1] = s + 1;
    else spans.push([s, s + 1]);
  });
  return spans
    .filter(([startS, endS]) => endS - startS >= MIN_EFFORT_S)
    .map(([startS, endS]) => {
      const work = samples.slice(startS, endS).reduce((sum, { targetW }) => sum + targetW, 0);
      return { startS, endS, intensity: work / (endS - startS) / cp };
    });
}
