import type { FitnessSignature } from "./fitness.js";

// ─── Blueprint (input from JSON) ────────────────────────────────────────────

export interface RaceMetadata {
  id: string;
  name: string;
  race_type: string;
  character: string;
  blueprint_version: string;
}

export type ClimbCharacter = "punchy" | "grinder" | "explosive" | "sustained" | "mixed";

export interface ClimbDefinition {
  id: string;
  name: string;
  gradient_range_percent: [number, number];
  duration_range_seconds: [number, number];
  surface: "cobbles" | "tarmac" | "mixed" | "gravel";
  character: ClimbCharacter;
}

export interface TerrainLibrary {
  climbs: ClimbDefinition[];
}

export type RecoveryStrategy = "full" | "partial" | "minimal" | "none";
export type PatternCharacter = "sawtooth" | "sustained-drain" | "stochastic" | "progressive";
export type DipTiming = "distributed-evenly" | "front-loaded" | "back-loaded" | "clustered";

export interface MPAPattern {
  dip_count: number;
  pattern_character: PatternCharacter;
  recovery_between_dips: RecoveryStrategy;
  /** Derived from pattern_character if not provided */
  dip_timing?: DipTiming;
}

export interface TerrainRules {
  climb_selection?: {
    count_range: [number, number];
    select_from_ids: string[];
    selection_method: "random" | "sequential" | "gradient-progression";
  };
}

export interface BlueprintSector {
  id: number;
  name: string;
  duration_fraction: number;
  mpa_pattern: MPAPattern;
  terrain_rules?: TerrainRules;
}

export interface RaceBlueprint {
  race_metadata: RaceMetadata;
  terrain_library: TerrainLibrary;
  sectors: BlueprintSector[];
  /** Focus durations per sector, keyed by difficulty level.
   *  Focus duration sets the point on the power-duration curve that
   *  determines XSS composition (Low/High/Peak ratios) for each sector.
   *  Lives in the blueprint because it defines race CHARACTER, not intensity.
   *  Falls back to difficulty overlay's focus_durations_by_sector if absent. */
  focus_durations?: {
    L1: Record<string, number>;
    L2: Record<string, number>;
    L3: Record<string, number>;
  };
}

// ─── Race Config (JSON-driven input) ──────────────────────────────────────

export type ObstacleType = "climb" | "cobble" | "gravel";

export interface ObstacleDefinition {
  name: string;
  type: ObstacleType;
  duration_range_min: [number, number];
  if_range: [number, number];
  xssr_range: [number, number];
  gap_to_next_min: number;
  character?: ClimbCharacter;
  surface?: "cobbles" | "tarmac" | "mixed" | "gravel";
  /** When true, feature budgeting will never drop this obstacle regardless of duration. */
  always_include?: boolean;
  /** Original position in the sector's features array (0-based).
   *  Preserves race-accurate chronological ordering through the pipeline. */
  feature_order?: number;
}

export interface NeutralStartEvent {
  name: string;
  description?: string;
  duration_min: number;
  if_profile: {
    type: "ramp" | "steady";
    if_start: number;
    if_end: number;
  };
}

export interface RaceConfigSector {
  id: number;
  name: string;
  duration_min: number;
  duration_share: number;
  if_avg: number;
  xssr_est: number;
  climbs: ObstacleDefinition[];
  cobbles: ObstacleDefinition[];
  gravel?: ObstacleDefinition[];
  events?: NeutralStartEvent[];
}

export interface RaceConfig {
  race_name: string;
  edition?: number;
  total_duration_min: number;
  sectors: RaceConfigSector[];
  focus_durations?: {
    L1: Record<string, number>;
    L2: Record<string, number>;
    L3: Record<string, number>;
  };
}

// ─── Difficulty Overlay ─────────────────────────────────────────────────────

export interface ClimbIntensitySettings {
  sustained_if_range: [number, number];
  punchy_if_range: [number, number];
  max_if_allowed: number;
}

export interface RecoverySettings {
  min_recovery_time_s: number;
  min_mpa_recovery_pct: number;
}

export interface DifficultyOverlay {
  level: "L1" | "L2" | "L3";
  target_ds: [number, number];
  focus_durations_by_sector: Record<string, number>;
  mpa_floor: { f_factor: number };
  recovery_intensity: { if_range: [number, number] };
  climb_intensity: ClimbIntensitySettings;
  recovery_settings: RecoverySettings;
}

// ─── Course Skeleton (Architect output) ─────────────────────────────────────

export interface XSSTargets {
  low: number;
  high: number;
  peak: number;
  total: number;
}

export interface CourseEvent {
  event_id: string;
  event_type: "climb" | "cobbles" | "gravel" | "technical";
  terrain_event_id: string;
  gradient_pct?: number;
  duration_range_s: [number, number];
  character: ClimbCharacter;
  surface?: string;

  /** Sequence order within sector (0-based) */
  position_in_sector: number;
  /** Fractional position hint 0.0–1.0 */
  position_hint_fraction: number;

  /** IF range [min, max] from difficulty overlay + character */
  intensity_range: [number, number];

  /** Minimum recovery time in seconds (hard constraint) */
  min_recovery_s: number;
  /** Target MPA recovery as % of (PP-CP) range, or null for "none" strategy */
  target_mpa_recovery_pct: number | null;

  /** "mpa_driven" for climbs (depletion-based), "time_based" for cobbles (fixed duration) */
  duration_mode?: "mpa_driven" | "time_based";
  /** XSS rate range from race config */
  xssr_range?: [number, number];
  /** True for architect-injected micro-events in gaps. Optimizer may skip if MPA not recovered. */
  is_injected?: boolean;
}

export interface SectorSkeleton {
  sector_id: number;
  sector_name: string;
  duration_fraction: number;
  duration_target_s: number;
  /** Focus duration in seconds — defines XSS composition for this sector */
  focus_duration_s: number;
  xss_targets: XSSTargets;
  course_events: CourseEvent[];
}

export interface CourseSkeleton {
  workout_duration_s: number;
  athlete: FitnessSignature;
  difficulty_overlay: DifficultyOverlay;
  sectors: SectorSkeleton[];
}
