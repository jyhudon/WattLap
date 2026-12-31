/**
 * Main Optimizer Entry Point
 *
 * Processes a CourseSkeleton through the optimizer to produce a
 * second-by-second PowerTimeline and WorkoutDiagnostics.
 *
 * Two-stage architecture:
 *   Stage 1: Architect → CourseSkeleton (course structure)
 *   Stage 2: Optimizer → PowerTimeline (tactical execution)
 *
 * Source: Spec Section 9 — Optimizer Algorithm
 */
import type {
  CourseSkeleton,
  PowerTimeline,
  WorkoutDiagnostics,
  WorkoutQuality,
  SectorReport,
  SectorGrade,
  XSSBreakdown,
  TimelineEvent,
} from "../types/index.js";
import type { OptState, TimelineFrame, PlacedEvent } from "./types.js";
import { createInitialState } from "./simulate.js";
import { processSector, classifySectorResult } from "./sector-processor.js";
import { executeInterSectorTransition } from "./recovery.js";
import { SeededRng } from "../architect/rng.js";

// ─── Constants ──────────────────────────────────────────────────────────────

/** Max sector retries (total attempts = 1 initial + 2 retries) */
const MAX_SECTOR_RETRIES = 2;

/** Progressive MPA floor: base% + 2% per sector */
const MPA_FLOOR_INCREMENT_PER_SECTOR = 0.02;

// ─── Optimizer Options ──────────────────────────────────────────────────────

export interface OptimizeWorkoutOptions {
  /** RNG seed. Defaults to Date.now(). */
  seed?: number;
  /** Variation number for different workout variations. Defaults to 0. */
  variationNumber?: number;
}

// ─── Optimizer Result ───────────────────────────────────────────────────────

export interface OptimizeWorkoutResult {
  timeline: PowerTimeline;
  diagnostics: WorkoutDiagnostics;
}

// ─── Main Optimizer ─────────────────────────────────────────────────────────

/**
 * Generate a complete workout from a CourseSkeleton.
 *
 * This is the main entry point for Stage 2 of the two-stage architecture.
 * It processes each sector through 4 phases (course events, gap-filling,
 * smart swap, sector close) with sector-level retry on poor results.
 *
 * @param skeleton - The CourseSkeleton from the Architect
 * @param options - Optional seed and variation number
 * @returns PowerTimeline and WorkoutDiagnostics
 */
export function optimizeWorkout(
  skeleton: CourseSkeleton,
  options: OptimizeWorkoutOptions = {},
): OptimizeWorkoutResult {
  const startTime = Date.now();
  const seed = options.seed ?? Date.now();
  const rng = new SeededRng(seed + (options.variationNumber ?? 0));

  const athlete = skeleton.athlete;
  const difficulty = skeleton.difficulty_overlay;

  // Compute MPA floor from difficulty overlay
  const baseMPAFloor = athlete.CP +
    difficulty.mpa_floor.f_factor * (athlete.PP - athlete.CP);

  // Initialize optimizer state (pass workout duration for DS τ = duration/8)
  const state = createInitialState(athlete, baseMPAFloor, skeleton.workout_duration_s);

  // Results accumulation
  const sectorReports: SectorReport[] = [];
  const allTimelineEvents: TimelineEvent[] = [];
  const allFrames: TimelineFrame[] = [];
  const totalXSS: XSSBreakdown = { low: 0, high: 0, peak: 0, total: 0 };
  const sectorGrades: SectorGrade[] = [];

  // ─── Process Each Sector ──────────────────────────────────────────────

  for (let sectorIdx = 0; sectorIdx < skeleton.sectors.length; sectorIdx++) {
    const sector = skeleton.sectors[sectorIdx]!;

    // Progressive MPA floor: base + 2% per sector
    state.mpa_floor = baseMPAFloor +
      sectorIdx * MPA_FLOOR_INCREMENT_PER_SECTOR * (athlete.PP - athlete.CP);

    // Save state at sector entry for potential retry
    const sectorEntryState = {
      current_mpa: state.current_mpa,
      wp_balance: state.wp_balance,
      current_time_s: state.current_time_s,
      workout_elapsed_s: state.workout_elapsed_s,
    };

    let bestResult: ReturnType<typeof processSector> | null = null;
    let bestGrade: SectorGrade = "FAIL";
    let attempts = 0;
    const sectorRng = new SeededRng(seed + sectorIdx * 1000 + (options.variationNumber ?? 0));

    for (let attempt = 0; attempt <= MAX_SECTOR_RETRIES; attempt++) {
      attempts = attempt + 1;

      // On retry: reset sector-level state but keep MPA/W' from sector entry
      if (attempt > 0) {
        state.current_mpa = sectorEntryState.current_mpa;
        state.wp_balance = sectorEntryState.wp_balance;
        state.current_time_s = sectorEntryState.current_time_s;
        state.workout_elapsed_s = sectorEntryState.workout_elapsed_s;
        // Advance PRNG for different variety choices
        sectorRng.next();
        sectorRng.next();
        sectorRng.next();
      }

      const result = processSector(sector, state, skeleton, sectorRng);

      // Keep the best result (PASS > FAIL)
      if (bestResult === null || (result.grade === "PASS" && bestGrade === "FAIL")) {
        bestResult = result;
        bestGrade = result.grade;
      }

      // Accept on PASS
      if (result.grade === "PASS") {
        break;
      }

      // FAIL: retry if attempts remain
      if (attempt < MAX_SECTOR_RETRIES) {
        result.warnings.push(
          `Sector retry #${attempt + 1}: FAIL`,
        );
        continue;
      }

      // Max retries: accept what we have
      break;
    }

    const result = bestResult!;
    sectorGrades.push(bestGrade);

    // Accumulate XSS
    totalXSS.low += result.xss_actual.low;
    totalXSS.high += result.xss_actual.high;
    totalXSS.peak += result.xss_actual.peak;
    totalXSS.total += result.xss_actual.total;

    // Convert placed events to timeline events
    for (const placed of result.placed_events) {
      allTimelineEvents.push(placedToTimelineEvent(placed));
    }
    allFrames.push(...result.timeline_frames);

    // Build sector report
    const xssErrorPct: XSSBreakdown = {
      low: sector.xss_targets.low > 0
        ? ((result.xss_actual.low - sector.xss_targets.low) / sector.xss_targets.low) * 100
        : 0,
      high: sector.xss_targets.high > 0
        ? ((result.xss_actual.high - sector.xss_targets.high) / sector.xss_targets.high) * 100
        : 0,
      peak: sector.xss_targets.peak > 0
        ? ((result.xss_actual.peak - sector.xss_targets.peak) / sector.xss_targets.peak) * 100
        : 0,
      total: sector.xss_targets.total > 0
        ? ((result.xss_actual.total - sector.xss_targets.total) / sector.xss_targets.total) * 100
        : 0,
    };

    // Compute XSS/h rates
    const durationH = result.duration_actual_s / 3600;
    const targetDurationH = sector.duration_target_s / 3600;
    const xssRateTarget: XSSBreakdown = {
      low: targetDurationH > 0 ? sector.xss_targets.low / targetDurationH : 0,
      high: targetDurationH > 0 ? sector.xss_targets.high / targetDurationH : 0,
      peak: targetDurationH > 0 ? sector.xss_targets.peak / targetDurationH : 0,
      total: targetDurationH > 0 ? sector.xss_targets.total / targetDurationH : 0,
    };
    const xssRateActual: XSSBreakdown = {
      low: durationH > 0 ? result.xss_actual.low / durationH : 0,
      high: durationH > 0 ? result.xss_actual.high / durationH : 0,
      peak: durationH > 0 ? result.xss_actual.peak / durationH : 0,
      total: durationH > 0 ? result.xss_actual.total / durationH : 0,
    };

    sectorReports.push({
      sector_id: String(sector.sector_id),
      grade: bestGrade,
      attempts,
      xss_target: { ...sector.xss_targets },
      xss_actual: result.xss_actual,
      xss_error_pct: xssErrorPct,
      xss_rate_target: xssRateTarget,
      xss_rate_actual: xssRateActual,
      events_placed: result.events_placed,
      events_backtracked: result.events_backtracked,
      smart_swaps_executed: result.smart_swaps_executed,
      mpa_floor_breaches: result.mpa_floor_breaches,
      warnings: result.warnings,
      duration_target_s: sector.duration_target_s,
      duration_actual_s: result.duration_actual_s,
      focus_duration_s: sector.focus_duration_s,
      ds_at_sector_end: result.ds_at_sector_end,
    });

    // Inter-sector transition (if not the last sector)
    if (sectorIdx < skeleton.sectors.length - 1) {
      const transitionFrames = executeInterSectorTransition(state, athlete);
      allFrames.push(...transitionFrames);

      // Create transition timeline event
      allTimelineEvents.push({
        start_time_s: state.current_time_s - 30,
        end_time_s: state.current_time_s,
        event_type: "inter-sector-transition",
        power_profile: transitionFrames.map((f) => f.power),
        xss_contribution: { low: 0, high: 0, peak: 0 },
        mpa_at_start: transitionFrames[0]?.mpa ?? state.current_mpa,
        mpa_at_end: state.current_mpa,
      });
    }
  }

  // ─── Workout Quality Classification ───────────────────────────────────

  const quality = classifyWorkoutQuality(
    sectorGrades,
    sectorReports,
    allFrames.length,
    skeleton.workout_duration_s,
  );

  const generationTimeMs = Date.now() - startTime;

  // ─── Build Output ─────────────────────────────────────────────────────

  const timeline: PowerTimeline = {
    events: allTimelineEvents,
    total_duration_s: allFrames.length,
    actual_xss: totalXSS,
    max_ds: state.max_ds,
    validation_ready: quality === "PASS",
  };

  const diagnostics: WorkoutDiagnostics = {
    quality,
    generation_time_ms: generationTimeMs,
    sector_reports: sectorReports,
  };

  return { timeline, diagnostics };
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Classify overall workout quality: simple pass/fail.
 *
 * PASS requires:
 *   - All sectors PASS
 *   - No MPA floor breaches
 *   - DS within ±10% of target range (checked at optimizer level)
 */
function classifyWorkoutQuality(
  sectorGrades: SectorGrade[],
  sectorReports: SectorReport[],
  _totalDurationS: number,
  _targetDurationS: number,
): WorkoutQuality {
  const allSectorsPass = sectorGrades.every((g) => g === "PASS");
  const anyMPABreach = sectorReports.some((r) => r.mpa_floor_breaches > 0);

  if (!allSectorsPass || anyMPABreach) {
    return "FAIL";
  }

  return "PASS";
}

/**
 * Convert a PlacedEvent to a TimelineEvent (public type).
 */
function placedToTimelineEvent(placed: PlacedEvent): TimelineEvent {
  return {
    start_time_s: placed.start_s,
    end_time_s: placed.end_s,
    event_type: placed.event_type,
    event_id: placed.event_id,
    power_profile: placed.frames.map((f) => f.power),
    xss_contribution: {
      low: placed.xss_contributed.low,
      high: placed.xss_contributed.high,
      peak: placed.xss_contributed.peak,
    },
    mpa_at_start: placed.mpa_at_start,
    mpa_at_end: placed.mpa_at_end,
  };
}
