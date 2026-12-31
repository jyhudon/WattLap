/** One ride in progress, kept on the device so a reload does not lose it. */
import type { ClockSnapshot } from "@wattlap/course-model";
import type { CourseWorkout } from "./types";

const WORKOUT_KEY = "wattlap_course_ride_workout";
const CLOCK_KEY = "wattlap_course_ride_clock";

export interface SavedRide {
  workout: CourseWorkout;
  clock: ClockSnapshot;
}

export function saveRideWorkout(workout: CourseWorkout): void {
  try {
    localStorage.setItem(WORKOUT_KEY, JSON.stringify(workout));
  } catch {
    // Storage full or blocked: the ride still works, it just cannot be resumed
  }
}

/** Only timestamps are stored, so this is needed on every change but not every second. */
export function saveRideClock(clock: ClockSnapshot): void {
  try {
    localStorage.setItem(CLOCK_KEY, JSON.stringify(clock));
  } catch {
    // See above
  }
}

export function loadRide(): SavedRide | null {
  try {
    const workout = localStorage.getItem(WORKOUT_KEY);
    const clock = localStorage.getItem(CLOCK_KEY);
    return workout && clock ? { workout: JSON.parse(workout), clock: JSON.parse(clock) } : null;
  } catch {
    return null;
  }
}

export function clearRide(): void {
  try {
    localStorage.removeItem(WORKOUT_KEY);
    localStorage.removeItem(CLOCK_KEY);
  } catch {
    // Nothing to clear
  }
}
