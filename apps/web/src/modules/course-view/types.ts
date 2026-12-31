import type {
  CourseSkeleton,
  FitnessSignature,
  PowerTimeline,
  RawRaceBlueprint,
} from "@wattlap/core";

/** Everything needed to rebuild the course, also after a reload */
export interface CourseWorkout {
  raceId: string;
  timeline: PowerTimeline;
  skeleton: CourseSkeleton;
  athlete: FitnessSignature;
  blueprint?: RawRaceBlueprint;
  systemWeightKg?: number;
  /** Picks the race story. New with every generated workout. */
  storySeed?: number;
}
