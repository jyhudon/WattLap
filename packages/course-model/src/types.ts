/**
 * Course View contract. See specs/COURSE_VIEW_SPEC.md section 5.
 */
import type {
  PowerTimeline,
  CourseSkeleton,
  FitnessSignature,
  RawRaceBlueprint,
} from "@wattlap/core";

export type Surface = "tarmac" | "cobbles" | "gravel";
export type FeatureKind = "climb" | "cobbles" | "gravel" | "crosswind" | "finish";
export type StoryKind = "team_radio" | "feature_ahead" | "race" | "history" | "finish";

export interface CourseModelInput {
  timeline: PowerTimeline;
  skeleton: CourseSkeleton;
  athlete: FitnessSignature;
  /** Original race file. Without it the course has no notes, real km or true gradients. */
  blueprint?: RawRaceBlueprint;
  raceName?: string;
  /** Rider plus bike. Default 83 kg. */
  systemWeightKg?: number;
  /** Picks the race story. The same seed and workout tell the same race. */
  storySeed?: number;
}

export interface CourseSectorSpan {
  id: number;
  name: string;
  startS: number;
  endS: number;
}

export interface CourseSample {
  /** Condensed distance */
  km: number;
  heightM: number;
  gradientPct: number;
  surface: Surface;
  targetW: number;
  /** Planned MPA */
  mpaW: number;
  /** Matching point in the real race */
  realRaceKm: number;
}

export interface CourseFeature {
  id: string;
  name: string;
  kind: FeatureKind;
  /** Inclusive */
  startS: number;
  /** Exclusive */
  endS: number;
  surface: Surface;
  avgGradientPct: number;
  realKmStart?: number;
  realLengthKm?: number;
  note?: string;
  history?: string;
}

export interface StoryBeat {
  atS: number;
  kind: StoryKind;
  /** Feature or action the text is about, or who speaks */
  title: string;
  text: string;
  featureId?: string;
}

export interface CourseModel {
  raceName: string;
  /** Equals the number of exported seconds */
  totalSeconds: number;
  totalKm: number;
  /** 0 when the race file gives no distance */
  realRaceKm: number;
  sectors: CourseSectorSpan[];
  samples: CourseSample[];
  features: CourseFeature[];
  story: StoryBeat[];
}

export type RideState = "ready" | "riding" | "paused" | "finished";

/** The only way a view learns the rider's position. */
export interface PositionSource {
  start(): void;
  pause(): void;
  resume(): void;
  nudge(seconds: number): void;
  jumpTo(second: number): void;
  current(): { state: RideState; second: number; livePowerW?: number };
}
