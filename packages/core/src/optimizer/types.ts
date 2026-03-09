/**
 * Optimizer internal types.
 *
 * These complement the public types in types/optimizer.ts with
 * implementation-specific structures.
 */
import type { XSSBreakdown } from "../types/optimizer.js";

// ─── Race Event Library ─────────────────────────────────────────────────────

export type EventCategory = "sprint" | "attack" | "surge" | "tempo" | "positioning" | "chase" | "bridge" | "climb" | "recovery" | "steady";

export interface RaceEventDef {
  id: string;
  name: string;
  category: EventCategory;
  /** Allowed difficulty levels */
  allowed_difficulties: ("L1" | "L2" | "L3")[];
  /** IF range [min, max] — for sub-threshold events */
  if_range: [number, number];
  /** MPA depletion target percent (supra-threshold) */
  mpa_depletion_pct: number;
  /** Duration range [min, max] seconds */
  duration_range_s: [number, number];
  /** Whether this is MPA-driven or time-based */
  duration_mode: "mpa_driven" | "time_based";
}

// ─── Timeline Frame ─────────────────────────────────────────────────────────

export interface TimelineFrame {
  time_s: number;
  power: number;
  mpa: number;
  wp_balance: number;
}

// ─── Placed Event (in timeline) ─────────────────────────────────────────────

export interface PlacedEvent {
  event_id: string;
  event_type: string;
  category: EventCategory;
  start_s: number;
  end_s: number;
  power: number;
  frames: TimelineFrame[];
  xss_contributed: XSSBreakdown;
  mpa_at_start: number;
  mpa_at_end: number;
  terminated_early: boolean;
  termination_reason?: string;
  /** Whether this was a mandatory course event or gap-fill */
  is_course_event: boolean;
  /** "recovery" | "gap-filler" | "pre-course" | "pre-race" | "inter-sector" */
  recovery_context?: string;
}

// ─── State Snapshot (for backtracking) ───────────────────────────────────────

export interface StateSnapshot {
  current_mpa: number;
  wp_balance: number;
  sector_xss_low: number;
  sector_xss_high: number;
  sector_xss_peak: number;
  sector_xss_total: number;
  timeline_length: number;
  sector_elapsed_s: number;
  current_time_s: number;
  workout_elapsed_s: number;
}

// ─── Event History Entry ────────────────────────────────────────────────────

export interface EventHistoryEntry {
  event_id: string;
  category: EventCategory;
  placed_at_s: number;
  duration_s: number;
  intensity_actual: number;
}

// ─── Recovery Context ───────────────────────────────────────────────────────

export type RecoveryContext = "pre-course-event" | "pre-race-event" | "inter-sector" | "gap-filler" | "backtrack";

// ─── Optimizer Internal State ───────────────────────────────────────────────

export interface OptState {
  current_time_s: number;
  sector_elapsed_s: number;
  workout_elapsed_s: number;
  current_mpa: number;
  wp_balance: number;
  last_power: number;
  sector_xss: XSSBreakdown;
  current_event: string | null;
  time_since_last_supra: number;
  events_completed: number;
  mpa_floor: number;
  consecutive_violations: number;
  // Additional tracking
  gap_fill_events: number;
  backtracks_this_sector: number;
  event_history: EventHistoryEntry[];
  excluded_events: Set<string>;
  /** Force terminate signal from second-level */
  force_terminate: boolean;
  /** DS time constant: workout_duration_s / 8 */
  ds_tau: number;
  /** Difficulty Score EWMA (XSS rate smoothed over ds_tau seconds) */
  ds_ewma: number;
  /** Maximum Difficulty Score reached during the workout */
  max_ds: number;
}
