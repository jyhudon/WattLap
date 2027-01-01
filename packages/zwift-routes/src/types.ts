/** A full-length workout on a Zwift route, built on distance markers instead of time. */
import type { FitnessSignature } from "@wattlap/core";
import type { CourseSample, StoryBeat } from "@wattlap/course-model";

export type Level = "L1" | "L2" | "L3";

/** The parts of an imported Zwift course that the workout needs. Kilometre 0 is the start line. */
export interface RouteCourse {
  name: string;
  is_lap: boolean;
  profile: { step_m: number; altitude_m: number[] };
  features?: Array<{ id: string; type: "climb" | "sprint"; name: string; from_km: number; to_km: number }>;
  surfaces?: Array<{ from_km: number; to_km: number; type: string }>;
  /** other_ways: other ways to say a text of the story, by the text itself */
  radio?: { other_ways?: Record<string, string[]> };
  story?: {
    premise?: string;
    lines?: Array<{ at_km?: number; feature_id?: string; before_km?: number; text: string; lap?: "first" | "last" | "every" }>;
  };
}

export interface RouteOptions {
  /** HIE in joules */
  athlete: FitnessSignature;
  level: Level;
  laps?: number;
  /** Rider plus bike */
  systemWeightKg?: number;
  /** The same seed gives the same workout and story */
  seed: number;
}

/** attack: a hard effort of the race on a long stretch without climbs or sprints */
export type StepKind = "climb" | "attack" | "sprint" | "road";

export interface RouteStep {
  fromKm: number;
  toKm: number;
  watts: number;
  kind: StepKind;
  label: string;
  /** Average gradient of a climb */
  gradePct?: number;
  /** Planned */
  seconds: number;
}

/** A story message, tied to a place on the road */
export interface RouteBeat extends StoryBeat {
  km: number;
}

export interface RouteWorkout {
  name: string;
  level: Level;
  laps: number;
  km: number;
  seconds: number;
  xss: { low: number; high: number; peak: number; total: number };
  avgWatts: number;
  climbedM: number;
  /** Lowest planned reserve above threshold, 0 to 1 */
  lowestReserve: number;
  steps: RouteStep[];
  /** Planned ride, one value per second */
  samples: CourseSample[];
  /** Altitude every 100 m */
  profile: number[];
  /** The course's own lines about the road. The race itself is live, see live-race.ts. */
  story: RouteBeat[];
  /** Gravel, cobbles and the like, on every lap */
  surfaces: Array<{ fromKm: number; toKm: number; type: string }>;
  seed: number;
}
