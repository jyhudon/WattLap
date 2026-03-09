/**
 * Adaptive Recovery Module (Step 4)
 *
 * Physics-driven recovery with 4 contexts:
 *   - pre-course-event: Before terrain (climbs, cobbles)
 *   - pre-race-event: Before tactical events (surges, attacks)
 *   - inter-sector: Between sectors
 *   - gap-filler: Fill remaining time
 *
 * Recovery intensity, target MPA, and duration bounds are all
 * context-dependent with difficulty variations.
 *
 * Source: Spec Section 9, Step 4 — Adaptive Recovery Deep Dive
 */
import type { FitnessSignature, DifficultyOverlay, CourseEvent } from "../types/index.js";
import type { OptState, RecoveryContext, PlacedEvent, TimelineFrame } from "./types.js";
import { simulateAndAccumulate } from "./simulate.js";

// ─── Recovery Parameters ────────────────────────────────────────────────────

interface RecoveryParams {
  recovery_if: number;
  target_mpa_pct: number;
  min_duration_s: number;
  max_duration_s: number;
}

/**
 * Select recovery IF from difficulty overlay based on context.
 *
 * | Context       | IF Selection                    |
 * |---------------|---------------------------------|
 * | Pre-Course    | Midpoint of recovery IF range   |
 * | Pre-Race      | 60% position in IF range        |
 * | Inter-Sector  | 30% position in IF range        |
 * | Gap-Filler    | Minimum of IF range             |
 * | Backtrack     | Midpoint (same as pre-course)    |
 */
function selectRecoveryIF(
  context: RecoveryContext,
  difficulty: DifficultyOverlay,
): number {
  const [ifMin, ifMax] = difficulty.recovery_intensity.if_range;
  const range = ifMax - ifMin;

  switch (context) {
    case "pre-course-event":
      return ifMin + range * 0.5; // Midpoint
    case "pre-race-event":
      return ifMin + range * 0.6; // 60% position
    case "inter-sector":
      return ifMin + range * 0.3; // 30% position
    case "gap-filler":
      return ifMin; // Minimum
    case "backtrack":
      return ifMin + range * 0.5; // Same as pre-course
  }
}

/**
 * Calculate target MPA using 3-tier priority:
 *   1. Override from explicit context parameter
 *   2. Upcoming event's target_mpa_recovery_pct
 *   3. Default based on context
 *
 * Returns target MPA as percentage of (PP-CP) range above CP.
 */
function calculateTargetMPAPct(
  context: RecoveryContext,
  upcomingEvent: CourseEvent | null,
  overridePct?: number,
): number {
  // Priority 1: Explicit override
  if (overridePct !== undefined) return overridePct;

  // Priority 2: Upcoming event target
  if (upcomingEvent?.target_mpa_recovery_pct !== null && upcomingEvent?.target_mpa_recovery_pct !== undefined) {
    return upcomingEvent.target_mpa_recovery_pct;
  }

  // Priority 3: Context defaults
  // Keep MPA well above floor for headroom between events
  switch (context) {
    case "pre-course-event":
      return 80;
    case "pre-race-event":
      return 70;
    case "inter-sector":
      return 70;
    case "gap-filler":
      return 65;
    case "backtrack":
      return 70;
  }
}

/**
 * Get duration bounds by context.
 *
 * Base maximums per context:
 * | Context         | Min Duration                    | Base Max |
 * |-----------------|---------------------------------|----------|
 * | Pre-Course-Event| 30s (or event's min_recovery_s) | 600s     |
 * | Pre-Race-Event  | 30s (or event's min_recovery_s) | 600s     |
 * | Inter-Sector    | 60s                             | 900s     |
 * | Gap-Filler      | 30s                             | remaining|
 * | Backtrack       | 30s                             | 600s     |
 *
 * For in-sector contexts (pre-course, pre-race, backtrack), max_s is
 * capped by remainingSectorTimeS to prevent recovery from exceeding
 * the sector's time budget. The caller passes its allocated time budget;
 * getDurationBounds respects that allocation.
 */
function getDurationBounds(
  context: RecoveryContext,
  upcomingEvent: CourseEvent | null,
  remainingSectorTimeS: number,
): { min_s: number; max_s: number } {
  let minS: number;
  let baseMaxS: number;

  switch (context) {
    case "pre-course-event":
      minS = Math.max(30, upcomingEvent?.min_recovery_s ?? 30);
      baseMaxS = 600;
      break;
    case "pre-race-event":
      minS = Math.max(30, upcomingEvent?.min_recovery_s ?? 30);
      baseMaxS = 600;
      break;
    case "inter-sector":
      // Inter-sector transitions are outside sector time budgets
      return { min_s: 60, max_s: 900 };
    case "gap-filler":
      return {
        min_s: 30,
        max_s: Math.max(30, remainingSectorTimeS),
      };
    case "backtrack":
      minS = 30;
      baseMaxS = 600;
      break;
  }

  // Cap max duration by the remaining sector time budget.
  // The caller passes the time it can afford; respect that allocation
  // to prevent recovery from pushing the sector past its duration target.
  if (remainingSectorTimeS > 0) {
    baseMaxS = Math.min(baseMaxS, Math.max(minS, remainingSectorTimeS));
  }

  return { min_s: minS, max_s: baseMaxS };
}

/**
 * Apply difficulty variations to recovery parameters.
 *
 * L1: +5% target MPA, +30% min duration (extended recovery)
 * L3: -5% target MPA, keep min duration (minimal recovery)
 */
function applyDifficultyMods(
  params: RecoveryParams,
  difficulty: DifficultyOverlay,
): RecoveryParams {
  const modified = { ...params };

  if (difficulty.level === "L1") {
    modified.target_mpa_pct = Math.min(100, params.target_mpa_pct + 5);
    modified.min_duration_s = Math.ceil(params.min_duration_s * 1.3);
  } else if (difficulty.level === "L3") {
    modified.target_mpa_pct = Math.max(50, params.target_mpa_pct - 5);
  }

  return modified;
}

/**
 * Convert target MPA percentage to absolute watts.
 *
 * target_mpa_watts = CP + (target_mpa_pct / 100) * (PP - CP)
 */
function targetMPAToWatts(targetPct: number, athlete: FitnessSignature): number {
  return athlete.CP + (targetPct / 100) * (athlete.PP - athlete.CP);
}

/**
 * Check recovery termination conditions.
 *
 * Evaluation order:
 *  1. Max duration (safety cap)
 *  2. Below minimum — keep recovering
 *  3. Target MPA reached (primary exit)
 *  4. W' full (secondary exit, 99.5%)
 *  5. Continue
 */
function checkRecoveryTermination(
  durationS: number,
  state: OptState,
  targetMPAWatts: number,
  bounds: { min_s: number; max_s: number },
  athlete: FitnessSignature,
): { terminate: boolean; reason?: string } {
  // 1. Max duration
  if (durationS >= bounds.max_s) {
    return { terminate: true, reason: "recovery_max_duration" };
  }

  // 2. Below minimum
  if (durationS < bounds.min_s) {
    return { terminate: false };
  }

  // 3. Target MPA reached
  if (state.current_mpa >= targetMPAWatts) {
    return { terminate: true, reason: "recovery_target_reached" };
  }

  // 4. W' full
  if (state.wp_balance >= 0.995 * athlete.HIE) {
    return { terminate: true, reason: "wp_full" };
  }

  // 5. Continue
  return { terminate: false };
}

// ─── Public API ─────────────────────────────────────────────────────────────

export interface RecoveryResult {
  frames: TimelineFrame[];
  duration_s: number;
  recovery_power: number;
  mpa_before: number;
  mpa_after: number;
  wp_before: number;
  wp_after: number;
  termination_reason: string;
  warnings: string[];
}

/**
 * Execute adaptive recovery.
 *
 * Simulates second-by-second at context-dependent intensity until
 * MPA reaches the target or duration limits fire.
 *
 * If MPA is already above target, executes minimal recovery at min duration.
 */
export function executeAdaptiveRecovery(
  context: RecoveryContext,
  upcomingEvent: CourseEvent | null,
  state: OptState,
  athlete: FitnessSignature,
  difficulty: DifficultyOverlay,
  remainingSectorTimeS: number,
  options?: {
    target_mpa_pct?: number;
    min_duration?: number;
  },
): RecoveryResult {
  // Build base params
  const recoveryIF = selectRecoveryIF(context, difficulty);
  const targetMPAPct = calculateTargetMPAPct(context, upcomingEvent, options?.target_mpa_pct);
  const bounds = getDurationBounds(context, upcomingEvent, remainingSectorTimeS);

  if (options?.min_duration !== undefined) {
    bounds.min_s = Math.max(bounds.min_s, options.min_duration);
  }

  // Apply difficulty mods
  let params: RecoveryParams = {
    recovery_if: recoveryIF,
    target_mpa_pct: targetMPAPct,
    min_duration_s: bounds.min_s,
    max_duration_s: bounds.max_s,
  };
  params = applyDifficultyMods(params, difficulty);

  // Ensure recovery IF < 1.0 (guardrail)
  if (params.recovery_if >= 1.0) {
    params.recovery_if = 0.95;
  }

  const recoveryPower = Math.round(params.recovery_if * athlete.CP);
  const targetMPAWatts = targetMPAToWatts(params.target_mpa_pct, athlete);

  const mpa_before = state.current_mpa;
  const wp_before = state.wp_balance;
  const frames: TimelineFrame[] = [];
  const warnings: string[] = [];
  let duration = 0;
  let terminationReason = "recovery_max_duration";

  // If already at or above target MPA, execute minimal recovery
  const alreadyRecovered = state.current_mpa >= targetMPAWatts;

  // Absolute safety floor
  const absMinDuration = Math.max(10, params.min_duration_s);

  while (duration < params.max_duration_s) {
    const frame = simulateAndAccumulate(recoveryPower, state, athlete);
    frames.push(frame);
    duration++;

    // If already recovered, just run the minimum duration
    if (alreadyRecovered && duration >= absMinDuration) {
      terminationReason = "recovery_target_reached";
      break;
    }

    const check = checkRecoveryTermination(
      duration,
      state,
      targetMPAWatts,
      { min_s: absMinDuration, max_s: params.max_duration_s },
      athlete,
    );
    if (check.terminate) {
      terminationReason = check.reason ?? "recovery_max_duration";
      break;
    }
  }

  // Post-recovery validation
  if (duration < params.min_duration_s) {
    warnings.push(
      `Recovery duration (${duration}s) < minimum (${params.min_duration_s}s)`,
    );
  }
  if (recoveryPower >= athlete.CP) {
    warnings.push(
      `Recovery power (${recoveryPower}W) >= CP (${athlete.CP}W)`,
    );
  }
  if (state.current_mpa < mpa_before - 1) {
    warnings.push(
      `MPA decreased during recovery: ${mpa_before.toFixed(1)} → ${state.current_mpa.toFixed(1)}`,
    );
  }
  if (state.wp_balance < wp_before - 10) {
    warnings.push(
      `W' decreased during recovery: ${wp_before.toFixed(0)} → ${state.wp_balance.toFixed(0)}`,
    );
  }

  return {
    frames,
    duration_s: duration,
    recovery_power: recoveryPower,
    mpa_before,
    mpa_after: state.current_mpa,
    wp_before,
    wp_after: state.wp_balance,
    termination_reason: terminationReason,
    warnings,
  };
}

/**
 * Execute a minimal spin recovery (IF 0.55).
 * Used after force termination or for transition periods.
 */
export function executeSpinRecovery(
  durationS: number,
  state: OptState,
  athlete: FitnessSignature,
): TimelineFrame[] {
  const spinPower = Math.round(0.55 * athlete.CP);
  const frames: TimelineFrame[] = [];

  for (let i = 0; i < durationS; i++) {
    frames.push(simulateAndAccumulate(spinPower, state, athlete));
  }

  return frames;
}

/**
 * Execute inter-sector transition.
 * 30 seconds at 0.55 × CP as per spec.
 */
export function executeInterSectorTransition(
  state: OptState,
  athlete: FitnessSignature,
): TimelineFrame[] {
  return executeSpinRecovery(30, state, athlete);
}
