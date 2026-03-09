/**
 * Second-by-second simulation helpers for the Optimizer.
 *
 * Wraps the Section 8 physics engine with XSS accumulation and state tracking.
 */
import type { FitnessSignature } from "../types/index.js";
import type { OptState, TimelineFrame } from "./types.js";
import { simulateSecond, calculateStrain, calculateWorkAllocation } from "../physics/index.js";

/**
 * Simulate one second and accumulate XSS into state.
 * Returns the timeline frame.
 */
export function simulateAndAccumulate(
  power: number,
  state: OptState,
  athlete: FitnessSignature,
): TimelineFrame {
  const step = simulateSecond(power, state.current_mpa, state.wp_balance, athlete);

  // MPA floor check (second-level termination)
  if (step.mpa < state.mpa_floor) {
    state.consecutive_violations++;
    if (state.consecutive_violations >= 5) {
      state.force_terminate = true;
    }
  } else {
    state.consecutive_violations = 0;
  }

  state.current_mpa = step.mpa;
  state.wp_balance = step.wp_balance;
  state.last_power = power;

  // XSS accumulation using Section 8 equations (calibrated)
  const alpha = 1 / state.ds_tau; // EWMA smoothing: τ = workout_duration / 8

  if (power > 0) {
    const strain = calculateStrain(power, step.mpa, athlete);
    const alloc = calculateWorkAllocation(power, athlete);
    const norm = (athlete.PP / (athlete.CP * athlete.CP)) * (100 / 3600);

    // XSS uses damped strain_rate (calibrated w = 0.26)
    const lowXss = (strain.strain_rate * (alloc.low / power)) * norm;
    const highXss = (strain.strain_rate * (alloc.high / power)) * norm;
    const peakXss = (strain.strain_rate * (alloc.peak / power)) * norm;

    state.sector_xss.low += lowXss;
    state.sector_xss.high += highXss;
    state.sector_xss.peak += peakXss;
    state.sector_xss.total += lowXss + highXss + peakXss;

    // Difficulty Score: uses FRESH strain rate (no fatigue amplification)
    // DS with fresh k matches ground truth across 4 rides (avg |err| 2.7%)
    const xssPerHourForDS = strain.xss_per_second_fresh * 3600;
    state.ds_ewma = state.ds_ewma + alpha * (xssPerHourForDS - state.ds_ewma);
    if (state.ds_ewma > state.max_ds) {
      state.max_ds = state.ds_ewma;
    }
  } else {
    // Zero-power: DS EWMA decays toward 0
    state.ds_ewma = state.ds_ewma + alpha * (0 - state.ds_ewma);
  }

  // Track supra-threshold timing
  if (power >= athlete.CP) {
    state.time_since_last_supra = 0;
  } else {
    state.time_since_last_supra++;
  }

  // Advance clocks
  state.current_time_s++;
  state.sector_elapsed_s++;
  state.workout_elapsed_s++;

  return {
    time_s: state.current_time_s,
    power,
    mpa: step.mpa,
    wp_balance: step.wp_balance,
  };
}

/**
 * Create a fresh optimizer state.
 * @param workoutDurationS — total workout duration in seconds, used to compute DS τ = duration / 8
 */
export function createInitialState(
  athlete: FitnessSignature,
  mpaFloor: number,
  workoutDurationS: number = 3600,
): OptState {
  return {
    current_time_s: 0,
    sector_elapsed_s: 0,
    workout_elapsed_s: 0,
    current_mpa: athlete.PP,
    wp_balance: athlete.HIE,
    last_power: 0,
    sector_xss: { low: 0, high: 0, peak: 0, total: 0 },
    current_event: null,
    time_since_last_supra: 9999,
    events_completed: 0,
    mpa_floor: mpaFloor,
    consecutive_violations: 0,
    gap_fill_events: 0,
    backtracks_this_sector: 0,
    event_history: [],
    excluded_events: new Set(),
    force_terminate: false,
    ds_tau: workoutDurationS / 8,
    ds_ewma: 0,
    max_ds: 0,
  };
}

/**
 * Capture a snapshot for backtracking.
 */
export function captureSnapshot(state: OptState, timelineLength: number): import("./types.js").StateSnapshot {
  return {
    current_mpa: state.current_mpa,
    wp_balance: state.wp_balance,
    sector_xss_low: state.sector_xss.low,
    sector_xss_high: state.sector_xss.high,
    sector_xss_peak: state.sector_xss.peak,
    sector_xss_total: state.sector_xss.total,
    timeline_length: timelineLength,
    sector_elapsed_s: state.sector_elapsed_s,
    current_time_s: state.current_time_s,
    workout_elapsed_s: state.workout_elapsed_s,
  };
}

/**
 * Restore state from snapshot.
 */
export function restoreSnapshot(state: OptState, snap: import("./types.js").StateSnapshot): void {
  state.current_mpa = snap.current_mpa;
  state.wp_balance = snap.wp_balance;
  state.sector_xss.low = snap.sector_xss_low;
  state.sector_xss.high = snap.sector_xss_high;
  state.sector_xss.peak = snap.sector_xss_peak;
  state.sector_xss.total = snap.sector_xss_total;
  state.sector_elapsed_s = snap.sector_elapsed_s;
  state.current_time_s = snap.current_time_s;
  state.workout_elapsed_s = snap.workout_elapsed_s;
  state.force_terminate = false;
  state.consecutive_violations = 0;
}
