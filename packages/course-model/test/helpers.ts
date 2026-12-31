import { buildCourseSkeleton, getRaceConfig, getRawBlueprint, optimizeWorkout } from "@wattlap/core";
import type { DifficultyOverlay, FitnessSignature } from "@wattlap/core";
import { buildCourseModel } from "../src/index.js";

export const RACES = ["amstel-gold-race", "paris-roubaix", "strade-bianche", "tour-of-flanders"];
export const LEVELS = ["L1", "L2", "L3"] as const;
export const DURATIONS = [60, 90, 120, 180];
export const ATHLETES: FitnessSignature[] = [
  { PP: 1000, HIE: 20000, CP: 260 },
  { PP: 700, HIE: 14000, CP: 190 },
  { PP: 1350, HIE: 28000, CP: 340 },
];

/** Copy of getDifficultyOverlay() in apps/web/src/lib/workout-generator.ts */
const overlay = (
  level: "L1" | "L2" | "L3",
  target_ds: [number, number],
  f_factor: number,
  recovery: [number, number],
  sustained: [number, number],
  punchy: [number, number],
  min_recovery_time_s: number,
  min_mpa_recovery_pct: number,
): DifficultyOverlay => ({
  level,
  target_ds,
  focus_durations_by_sector: {},
  mpa_floor: { f_factor },
  recovery_intensity: { if_range: recovery },
  climb_intensity: { sustained_if_range: sustained, punchy_if_range: punchy, max_if_allowed: 2.5 },
  recovery_settings: { min_recovery_time_s, min_mpa_recovery_pct },
});
const OVERLAYS = {
  L1: overlay("L1", [65, 90], 0.5, [0.5, 0.6], [0.75, 0.85], [0.85, 0.95], 120, 80),
  L2: overlay("L2", [90, 110], 0.4, [0.6, 0.7], [0.85, 0.95], [0.95, 1.05], 90, 75),
  L3: overlay("L3", [110, 130], 0.3, [0.7, 0.8], [0.95, 1.1], [1.05, 1.2], 60, 65),
};

export function makeWorkout(
  raceId: string,
  level: (typeof LEVELS)[number],
  minutes: number,
  seed: number,
  athlete = ATHLETES[0]!,
) {
  const skeleton = buildCourseSkeleton(getRaceConfig(raceId)!, OVERLAYS[level], minutes, athlete, { seed });
  const { timeline } = optimizeWorkout(skeleton, { seed });
  return { timeline, skeleton, athlete, blueprint: getRawBlueprint(raceId) };
}

export const makeModel = (...args: Parameters<typeof makeWorkout>) => {
  const workout = makeWorkout(...args);
  return { workout, model: buildCourseModel(workout) };
};
