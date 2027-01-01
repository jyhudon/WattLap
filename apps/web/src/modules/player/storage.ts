/** Rider settings and the ride in progress, kept on this computer. */
import { DEFAULT_CADENCE, type RideSettings, type RideSnapshot } from "@wattlap/trainer";
import type { CourseWorkout } from "@/modules/course-view/types";

const SETTINGS = "wattlap_player_settings";
const WORKOUT = "wattlap_player_workout";
const RIDE = "wattlap_player_ride";

export interface SavedPlayerRide {
  workout: CourseWorkout;
  ride: RideSnapshot;
}

const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the ride still works, it just cannot be picked up after a reload
  }
};
function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

/** A saved number outside its limits, or none at all, becomes the default */
const number = (x: unknown, lo: number, hi: number, fallback: number) =>
  typeof x === "number" && x >= lo && x <= hi ? x : fallback;

export const CADENCE_LIMITS = { low: 50, high: 110, narrowest: 6 };

export function loadSettings(): RideSettings {
  const s = read<Partial<RideSettings>>(SETTINGS);
  const low = number(s?.cadence?.low, CADENCE_LIMITS.low, CADENCE_LIMITS.high, DEFAULT_CADENCE.low);
  const high = number(s?.cadence?.high, CADENCE_LIMITS.low, CADENCE_LIMITS.high, DEFAULT_CADENCE.high);
  return {
    cadence: high - low >= CADENCE_LIMITS.narrowest ? { low, high } : DEFAULT_CADENCE,
    difficultyPct: number(s?.difficultyPct, 0, 100, 75),
    // A lighter day is a choice for one ride
    intensityPct: 100,
  };
}
export const saveSettings = (s: RideSettings) => write(SETTINGS, s);

export const saveRideStart = (workout: CourseWorkout) => write(WORKOUT, workout);
export const saveRideProgress = (ride: RideSnapshot) => write(RIDE, ride);
export function loadPlayerRide(): SavedPlayerRide | null {
  const workout = read<CourseWorkout>(WORKOUT);
  const ride = read<RideSnapshot>(RIDE);
  return workout && ride?.ridden?.length ? { workout, ride } : null;
}
export function clearPlayerRide(): void {
  try {
    localStorage.removeItem(WORKOUT);
    localStorage.removeItem(RIDE);
  } catch {
    // Nothing to clear
  }
}
