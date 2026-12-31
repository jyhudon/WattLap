/**
 * XSS breakdown across energy systems.
 */
export interface XSSBreakdown {
  low: number;
  high: number;
  peak: number;
  total: number;
}

/**
 * Optimizer state maintained during workout generation.
 * Source: Spec Section 9, Step 3 (12 fields)
 */
export interface OptimizerState {
  /** Current absolute time in seconds */
  current_time_s: number;
  /** Time elapsed within current sector in seconds */
  sector_elapsed_s: number;
  /** Total workout time elapsed in seconds */
  workout_elapsed_s: number;
  /** Current MPA in watts */
  current_mpa: number;
  /** Current W' balance in joules */
  wp_balance: number;
  /** Last power output in watts */
  last_power: number;
  /** XSS accumulated in current sector */
  sector_xss_accumulated: XSSBreakdown;
  /** Currently executing event identifier, or null */
  current_event: string | null;
  /** Seconds since last supra-threshold effort */
  time_since_last_supra_threshold: number;
  /** Number of events completed in current sector */
  events_completed_this_sector: number;
  /** MPA safety floor for current sector in watts */
  mpa_floor_current_sector: number;
  /** Count of consecutive constraint violations */
  consecutive_violations: number;
}

/**
 * A single event in the final power timeline.
 * Source: Spec Section 9, Workout Timeline
 */
export interface TimelineEvent {
  /** Absolute start time in seconds */
  start_time_s: number;
  /** Absolute end time in seconds */
  end_time_s: number;
  /** Type of event */
  event_type: string;
  /** Label of the course or race event placed here (read-only, for display) */
  event_id?: string;
  /** Second-by-second power values in watts */
  power_profile: number[];
  /** XSS contributed by this event */
  xss_contribution: Omit<XSSBreakdown, "total">;
  /** MPA at event start in watts */
  mpa_at_start: number;
  /** MPA at event end in watts */
  mpa_at_end: number;
}

/**
 * Complete second-by-second power timeline output from the optimizer.
 * Source: Spec Section 9, Workout Timeline
 */
export interface PowerTimeline {
  /** Ordered list of timeline events */
  events: TimelineEvent[];
  /** Total workout duration in seconds */
  total_duration_s: number;
  /** Actual XSS achieved */
  actual_xss: XSSBreakdown;
  /** Maximum Difficulty Score reached */
  max_ds: number;
  /** Whether the timeline passed validation */
  validation_ready: boolean;
}

/**
 * Result of an event termination check.
 * Source: Spec Section 9, termination functions
 */
export interface TerminationResult {
  /** Whether the event should terminate */
  terminate: boolean;
  /** Reason for termination */
  reason?:
    | "mpa_floor_breach"
    | "wp_critical"
    | "max_duration"
    | "depletion_target_reached"
    | "time_complete"
    | "recovery_max_duration"
    | "recovery_target_reached"
    | "wp_full";
}

/**
 * Validation result for an individual sector.
 * Simple pass/fail: XSS total within ±20%, components within ±20%.
 */
export type SectorGrade = "PASS" | "FAIL";

/**
 * Overall workout quality: PASS if all sectors pass + DS within target range.
 */
export type WorkoutQuality = "PASS" | "FAIL";

/**
 * Diagnostic report for a single sector.
 * Source: Spec Section 9, Step 8
 */
export interface SectorReport {
  sector_id: string;
  grade: SectorGrade;
  /** Number of generation attempts (1 = first try) */
  attempts: number;
  xss_target: XSSBreakdown;
  xss_actual: XSSBreakdown;
  xss_error_pct: XSSBreakdown;
  /** XSS per hour target rates */
  xss_rate_target: XSSBreakdown;
  /** XSS per hour actual rates */
  xss_rate_actual: XSSBreakdown;
  events_placed: number;
  events_backtracked: number;
  smart_swaps_executed: number;
  /** Count of force-terminated events due to MPA floor breach */
  mpa_floor_breaches: number;
  warnings: string[];
  duration_target_s: number;
  duration_actual_s: number;
  /** Focus duration used for this sector (seconds) */
  focus_duration_s: number;
  /** DS EWMA at sector end */
  ds_at_sector_end: number;
}

/**
 * Complete diagnostics for a generated workout.
 * Source: Spec Section 9, Step 8
 */
export interface WorkoutDiagnostics {
  quality: WorkoutQuality;
  /** Wall-clock generation time in milliseconds */
  generation_time_ms: number;
  /** One report per sector */
  sector_reports: SectorReport[];
}
