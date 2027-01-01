/**
 * Course files a rider can add to WattLap: real races and Zwift routes.
 * See decisions/2026-12-31_imported-courses.md.
 */
import type { RawFeature, RawRaceBlueprint } from "@wattlap/core";

/** Heights at even steps, starting at km 0. */
export interface HeightProfile {
  step_m: number;
  altitude_m: number[];
}

export interface CourseSource {
  kind: string;
  note?: string;
  url?: string;
}

/**
 * The radio of this course. Everything the director says on any course is in
 * WattLap already. This holds what only this course needs.
 */
export interface CourseRadio {
  /** Other ways to say a text of this file, by the text itself. One is picked for each ride. */
  other_ways?: Record<string, string[]>;
  /** One MP3 in base64 for each sentence. Made by tools/radio-voice/record-course.py, never by hand. */
  clips?: { director?: Record<string, string>; commentator?: Record<string, string> };
}

// ─── Zwift route ────────────────────────────────────────────────────────────

export interface ZwiftFeature {
  id: string;
  type: "climb" | "sprint";
  name: string;
  from_km: number;
  to_km: number;
}

export interface ZwiftSurface {
  from_km: number;
  to_km: number;
  type: string;
}

export interface ZwiftStoryLine {
  /** Either a place on the route, or a feature and the distance before it */
  at_km?: number;
  feature_id?: string;
  before_km?: number;
  /** Which lap the line belongs to. Default "first". */
  lap?: "first" | "last" | "every";
  text: string;
}

/** One lap of a Zwift route. Km 0 is the start line, after the lead-in. */
export interface ZwiftCourse {
  course_type: "zwift_route";
  format_version: string;
  id: string;
  name: string;
  world: string;
  distance_km: number;
  is_lap: boolean;
  /** Zwift's published figures */
  official?: { distance_km: number; elevation_m?: number; lead_in_km?: number };
  profile: HeightProfile;
  features: ZwiftFeature[];
  surfaces?: ZwiftSurface[];
  story?: { premise: string; lines: ZwiftStoryLine[] };
  radio?: CourseRadio;
  source: CourseSource;
}

// ─── Real race ──────────────────────────────────────────────────────────────

/** A climb, sector or finish as a published source lists it */
export interface SourcedFeature {
  /** Same name as the feature in the race file */
  name: string;
  km: number;
  length_km?: number;
  gradient_pct?: number;
  /** Web address the figures were read from */
  source: string;
}

/** A race feature. On a lap, lap_notes can replace tactical_note: one text per lap, the last one for the last lap. */
export interface LapFeature extends RawFeature {
  lap_notes?: string[];
}

/** A race blueprint (v1.1) with the evidence it was built from */
export interface RaceCourse extends RawRaceBlueprint {
  course_type?: "race";
  /**
   * The file describes one lap: distance, climbing and time are for that lap.
   * A lap under an hour is repeated until the workout time runs out.
   */
  is_lap?: boolean;
  /** Team radio at the start of each lap. The last one is for the last lap. */
  lap_messages?: string[];
  radio?: CourseRadio;
  measured?: {
    profile?: HeightProfile & { source: CourseSource };
    features?: SourcedFeature[];
  };
}

export type CourseFile =
  | { type: "race"; name: string; course: RaceCourse }
  | { type: "zwift_route"; name: string; course: ZwiftCourse };

// ─── Fact check ─────────────────────────────────────────────────────────────

/** wrong: contradicts the data or impossible. look: worth a look. */
export type FindingLevel = "wrong" | "look";

export interface Finding {
  level: FindingLevel;
  text: string;
  /** Row of the feature list this is about */
  row?: number;
}

/** What a feature was compared with */
export type Evidence = "profile" | "source" | "none";

export interface CheckedFeature {
  name: string;
  kind: string;
  km?: number;
  lengthKm?: number;
  gradientPct?: number;
  evidence: Evidence;
  /** What the data says, when it differs or adds something */
  measured?: string;
  source?: string;
}

export interface FactCheck {
  distanceKm?: number;
  elevationM?: number;
  profile?: HeightProfile;
  /** Km of the profile that is km 0 of the race */
  profileStartKm: number;
  profileSource?: CourseSource;
  features: CheckedFeature[];
  findings: Finding[];
}
