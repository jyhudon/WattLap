/**
 * Step 4: Set Recovery Requirements
 *
 * Assigns min_recovery_s and target_mpa_recovery_pct to each course event
 * based on MPA pattern recovery strategy, event intensity, and difficulty
 * safety minimums.
 *
 * Source: Spec Section 9, Step 4 — Set Recovery Requirements
 */
import type {
  CourseEvent,
  DifficultyOverlay,
  MPAPattern,
  RecoveryStrategy,
} from "../types/index.js";

interface RecoveryParams {
  target_mpa_recovery_pct: number | null;
  min_recovery_s: number;
}

/**
 * Step 1: Base recovery parameters from strategy.
 *
 * | Strategy | Target MPA % | Min Recovery |
 * |----------|-------------|-------------|
 * | full     | 92.5%       | 180s        |
 * | partial  | 80.0%       | 120s        |
 * | minimal  | 65.0%       | 60s         |
 * | none     | null        | 0s          |
 */
function getBaseRecoveryParams(strategy: RecoveryStrategy): RecoveryParams {
  switch (strategy) {
    case "full":
      return { target_mpa_recovery_pct: 92.5, min_recovery_s: 180 };
    case "partial":
      return { target_mpa_recovery_pct: 80.0, min_recovery_s: 120 };
    case "minimal":
      return { target_mpa_recovery_pct: 65.0, min_recovery_s: 60 };
    case "none":
      return { target_mpa_recovery_pct: null, min_recovery_s: 0 };
    default:
      return { target_mpa_recovery_pct: 80.0, min_recovery_s: 120 };
  }
}

/**
 * Step 2: Adjust min duration for event intensity.
 *
 * Multiplier = min(0.7 + max_if × 0.4, 1.3)
 *  - IF 0.80 → ×0.9 (less recovery)
 *  - IF 1.00 → ×1.1 (baseline)
 *  - IF 1.25 → ×1.2
 *  - IF 1.50 → ×1.3 (capped)
 */
function adjustForIntensity(
  base: RecoveryParams,
  intensityRange: [number, number],
): RecoveryParams {
  const maxIf = intensityRange[1];
  const multiplier = Math.min(0.7 + maxIf * 0.4, 1.3);

  return {
    target_mpa_recovery_pct: base.target_mpa_recovery_pct,
    min_recovery_s: Math.round(base.min_recovery_s * multiplier),
  };
}

/**
 * Step 3: Apply difficulty safety minimums (floor, never ceiling).
 */
function applySafetyMinimums(
  adjusted: RecoveryParams,
  difficulty: DifficultyOverlay,
): RecoveryParams {
  const { min_recovery_time_s, min_mpa_recovery_pct } = difficulty.recovery_settings;

  return {
    target_mpa_recovery_pct:
      adjusted.target_mpa_recovery_pct !== null
        ? Math.max(adjusted.target_mpa_recovery_pct, min_mpa_recovery_pct)
        : null,
    min_recovery_s: Math.max(adjusted.min_recovery_s, min_recovery_time_s),
  };
}

/**
 * Set recovery requirements on all events.
 */
export function setRecoveryRequirements(
  events: CourseEvent[],
  difficulty: DifficultyOverlay,
  mpaPattern: MPAPattern,
): CourseEvent[] {
  const strategy = mpaPattern.recovery_between_dips;

  return events.map((event) => {
    const base = getBaseRecoveryParams(strategy);
    const intensityAdjusted = adjustForIntensity(base, event.intensity_range);
    const final = applySafetyMinimums(intensityAdjusted, difficulty);

    return {
      ...event,
      min_recovery_s: final.min_recovery_s,
      target_mpa_recovery_pct: final.target_mpa_recovery_pct,
    };
  });
}
