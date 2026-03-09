/**
 * Event Executor Module
 *
 * Handles second-by-second execution of both course events and race events
 * with MPA-driven termination.
 *
 * Event termination 7-step priority chain (spec Step 8.3):
 *   1. FORCE_TERMINATE (from second-level MPA floor breach)
 *   2. W' critically low (< 10% HIE)
 *   3. Max duration reached
 *   4. Below minimum duration — keep going
 *   5. MPA depletion target (supra-threshold)
 *   6. Time complete (sub-threshold)
 *   7. Continue
 *
 * Source: Spec Section 9, Steps 3 + 8
 */
import type { FitnessSignature, XSSBreakdown } from "../types/index.js";
import type { OptState, TimelineFrame, PlacedEvent, EventCategory } from "./types.js";
import { simulateAndAccumulate, captureSnapshot, restoreSnapshot } from "./simulate.js";

// ─── Event Termination ──────────────────────────────────────────────────────

interface TerminationCheck {
  terminate: boolean;
  reason?: string;
}

/**
 * Check event termination conditions in the exact priority order.
 */
function checkEventTermination(
  durationS: number,
  state: OptState,
  athlete: FitnessSignature,
  event: {
    duration_mode: "mpa_driven" | "time_based";
    duration_range_s: [number, number];
    mpa_depletion_target_pct: number;
    computed_duration_s?: number;
  },
): TerminationCheck {
  const [minDur, maxDur] = event.duration_range_s;

  // 1. FORCE TERMINATE (from second-level MPA floor breach)
  if (state.force_terminate) {
    return { terminate: true, reason: "mpa_floor_breach" };
  }

  // 2. EMERGENCY: W' critically low
  if (state.wp_balance < 0.10 * athlete.HIE) {
    return { terminate: true, reason: "wp_critical" };
  }

  // 3. MAX DURATION (hard safety cap)
  if (durationS >= maxDur) {
    return { terminate: true, reason: "max_duration" };
  }

  // 4. BELOW MINIMUM — keep going regardless
  if (durationS < minDur) {
    return { terminate: false };
  }

  // 5. PRIMARY: MPA depletion target reached (supra-threshold only)
  if (event.duration_mode === "mpa_driven") {
    const currentDepletionPct =
      ((athlete.PP - state.current_mpa) / (athlete.PP - athlete.CP)) * 100;
    if (currentDepletionPct >= event.mpa_depletion_target_pct) {
      return { terminate: true, reason: "depletion_target_reached" };
    }
  }

  // 6. PRIMARY: Time complete (sub-threshold only)
  if (event.duration_mode === "time_based") {
    const targetDuration = event.computed_duration_s ?? maxDur;
    if (durationS >= targetDuration) {
      return { terminate: true, reason: "time_complete" };
    }
  }

  // 7. CONTINUE
  return { terminate: false };
}

// ─── Public API ─────────────────────────────────────────────────────────────

export interface EventExecutionResult {
  frames: TimelineFrame[];
  duration_s: number;
  power: number;
  xss_contributed: XSSBreakdown;
  mpa_at_start: number;
  mpa_at_end: number;
  terminated_early: boolean;
  termination_reason: string;
  depletion_achieved: number;
  depletion_target: number;
}

/**
 * Execute an event (course or race) with second-by-second simulation.
 *
 * MPA-driven events terminate when depletion target is reached.
 * Time-based events terminate at the computed duration.
 *
 * The state is mutated in-place as the event progresses.
 */
export function executeEvent(
  power: number,
  state: OptState,
  athlete: FitnessSignature,
  config: {
    event_id: string;
    duration_mode: "mpa_driven" | "time_based";
    duration_range_s: [number, number];
    mpa_depletion_target_pct: number;
    computed_duration_s?: number;
  },
): EventExecutionResult {
  const mpa_at_start = state.current_mpa;
  const xss_before: XSSBreakdown = { ...state.sector_xss };
  const frames: TimelineFrame[] = [];
  let duration = 0;
  let terminationReason = "time_complete";
  let terminatedEarly = false;

  // Hard iteration cap: max_duration + safety margin
  const hardCap = config.duration_range_s[1] + 60;

  // Reset force_terminate before starting
  state.force_terminate = false;
  state.consecutive_violations = 0;

  while (duration < hardCap) {
    const frame = simulateAndAccumulate(power, state, athlete);
    frames.push(frame);
    duration++;

    const check = checkEventTermination(duration, state, athlete, config);
    if (check.terminate) {
      terminationReason = check.reason ?? "unknown";
      terminatedEarly = check.reason !== "depletion_target_reached" &&
                        check.reason !== "time_complete" &&
                        check.reason !== "max_duration";
      break;
    }
  }

  // Calculate XSS contributed by this event
  const xss_contributed: XSSBreakdown = {
    low: state.sector_xss.low - xss_before.low,
    high: state.sector_xss.high - xss_before.high,
    peak: state.sector_xss.peak - xss_before.peak,
    total: state.sector_xss.total - xss_before.total,
  };

  // Calculate depletion achieved
  const depletion_achieved =
    ((athlete.PP - state.current_mpa) / (athlete.PP - athlete.CP)) * 100;

  return {
    frames,
    duration_s: duration,
    power,
    xss_contributed,
    mpa_at_start,
    mpa_at_end: state.current_mpa,
    terminated_early: terminatedEarly,
    termination_reason: terminationReason,
    depletion_achieved,
    depletion_target: config.mpa_depletion_target_pct,
  };
}

/**
 * Build a PlacedEvent from an execution result.
 */
export function buildPlacedEvent(
  result: EventExecutionResult,
  eventId: string,
  eventType: string,
  category: EventCategory,
  isCourseEvent: boolean,
  startTimeS: number,
  recoveryContext?: string,
): PlacedEvent {
  return {
    event_id: eventId,
    event_type: eventType,
    category,
    start_s: startTimeS,
    end_s: startTimeS + result.duration_s,
    power: result.power,
    frames: result.frames,
    xss_contributed: result.xss_contributed,
    mpa_at_start: result.mpa_at_start,
    mpa_at_end: result.mpa_at_end,
    terminated_early: result.terminated_early,
    termination_reason: result.termination_reason,
    is_course_event: isCourseEvent,
    recovery_context: recoveryContext,
  };
}

// ─── Backtracking ───────────────────────────────────────────────────────────

export type BacktrackStrategy = "REPLACE_WITH_RECOVERY" | "REPLACE_WITH_SOFTER";

export interface BacktrackDecision {
  backtrack: boolean;
  strategy?: BacktrackStrategy;
}

/**
 * Determine if an event result should be backtracked.
 *
 * Conditions (spec Step 8.9):
 *   1. MPA floor breach force-terminated the event — applies to ALL events
 *   2. XSS overshoot beyond 110% hard cap — gap-fill events only
 *   3. Depletion target unreachable — gap-fill events only
 *      (skipped for near-threshold events where MPA depletion isn't physically achievable)
 *
 * Course events (climbs from blueprint) are protected: they represent
 * actual race terrain and MUST execute. Only MPA floor breach (safety
 * exit clause) can backtrack a course event.
 *
 * @param athlete Optional — when provided, Condition 3 is skipped for events
 *   executing near CP (power ≤ 1.03×CP) where MPA depletion is physically minimal.
 *   This prevents chase/surge events at near-threshold power from being wastefully
 *   backtracked when they contribute useful low/high XSS.
 */
export function shouldBacktrack(
  result: EventExecutionResult,
  state: OptState,
  sectorXssTarget: number,
  isCourseEvent: boolean = false,
  athlete?: FitnessSignature,
): BacktrackDecision {
  // Course events represent physical terrain (hills, cobbles, gravel) selected
  // by the Architect. They are immutable — the optimizer must execute them,
  // potentially at reduced intensity, but never remove them.
  if (isCourseEvent) {
    return { backtrack: false };
  }

  // Condition 1: MPA floor breach — applies to gap-fill events only
  if (result.termination_reason === "mpa_floor_breach") {
    return { backtrack: true, strategy: "REPLACE_WITH_RECOVERY" };
  }

  // Condition 2: XSS overshoot (gap-fill events only)
  if (state.sector_xss.total > sectorXssTarget * 1.10) {
    return { backtrack: true, strategy: "REPLACE_WITH_SOFTER" };
  }

  // Condition 3: Depletion target essentially unreachable (gap-fill only)
  // Skip for near-threshold events (power ≤ 1.03×CP) — at or near CP,
  // MPA depletion is physically minimal/impossible. These events still
  // contribute useful XSS and shouldn't be penalized for physics limitations.
  if (
    result.termination_reason === "max_duration" &&
    result.depletion_achieved < 0.25 * result.depletion_target
  ) {
    if (athlete && result.power <= athlete.CP * 1.03) {
      // Near-threshold: accept the event despite low depletion
      return { backtrack: false };
    }
    return { backtrack: true, strategy: "REPLACE_WITH_SOFTER" };
  }

  return { backtrack: false };
}
