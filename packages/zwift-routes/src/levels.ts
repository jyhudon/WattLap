/** The three levels. All are race-like and close together, as for the real races. */
import type { DifficultyOverlay, FitnessSignature } from "@wattlap/core";
import type { Level } from "./types.js";

interface LevelSettings {
  /** Copied from the web app's getDifficultyOverlay, so the engine treats both the same */
  overlay: DifficultyOverlay;
  focusS: number;
  /** Part of threshold on a long climb */
  climb: number;
  /** Most of the reserve (HIE) that one climb may use */
  reserve: number;
  /** Power between the climbs. The engine sees no need to recover after easy climbs and fills the road with tempo. */
  road: number;
  /** Part of threshold in a sprint */
  sprint: number;
}

const overlay = (
  level: Level,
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

export const LEVELS: Record<Level, LevelSettings> = {
  L1: { overlay: overlay("L1", [65, 90], 0.5, [0.5, 0.6], [0.75, 0.85], [0.85, 0.95], 120, 80), focusS: 1800, climb: 0.88, reserve: 0.35, road: 0.92, sprint: 1.2 },
  L2: { overlay: overlay("L2", [90, 110], 0.4, [0.6, 0.7], [0.85, 0.95], [0.95, 1.05], 90, 75), focusS: 1200, climb: 0.95, reserve: 0.45, road: 1, sprint: 1.4 },
  L3: { overlay: overlay("L3", [110, 130], 0.3, [0.7, 0.8], [0.95, 1.1], [1.05, 1.2], 60, 65), focusS: 600, climb: 1.02, reserve: 0.55, road: 1, sprint: 1.6 },
};

/** Target for a climb that takes this long, as a part of threshold. Short climbs are harder. */
export function climbIntensity(seconds: number, level: Level, { CP, HIE }: FitnessSignature): number {
  const { climb, reserve } = LEVELS[level];
  const most = 1 + (HIE * reserve) / (seconds * CP);
  return Math.min(climb * Math.min(most, 1.3), most);
}
