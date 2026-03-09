/**
 * Smart Swap Module (Step 6)
 *
 * Corrects XSS undershoots near sector end by replacing low-XSS
 * recovery periods with higher-XSS events using surgical timeline
 * modifications.
 *
 * Trigger conditions (ALL must be true):
 *   - Time remaining < 120s
 *   - Total XSS gap > 5
 *   - Has swappable recovery period
 *   - MPA headroom > 15%
 *
 * Max 3 swaps per sector.
 *
 * Source: Spec Section 9, Step 6 — Smart Swap Mechanism
 */
import type { FitnessSignature, DifficultyOverlay, XSSBreakdown } from "../types/index.js";
import type { OptState, PlacedEvent, TimelineFrame } from "./types.js";
import type { XSSGap } from "./event-selection.js";
import { selectRaceEvent } from "./event-selection.js";
import { executeEvent, buildPlacedEvent } from "./event-executor.js";
import { simulateAndAccumulate } from "./simulate.js";
import { SeededRng } from "../architect/rng.js";

// ─── Constants ──────────────────────────────────────────────────────────────

const MAX_SWAPS_PER_SECTOR = 3;
const MIN_RECOVERY_DURATION_FOR_SWAP = 60; // seconds
const LOOKBACK_WINDOW_S = 600; // 10 minutes
const DURATION_FIT_RATIO = 0.8; // replacement must be >= 80% of removed

// Scoring weights
const DURATION_WEIGHT = 30;
const RECENCY_WEIGHT = 20;
const INTENSITY_WEIGHT = 15;
const TYPE_BONUS_GAP_FILLER = 10;
const TYPE_BONUS_RECOVERY = 5;

// ─── Swap Candidate Identification ──────────────────────────────────────────

interface SwapCandidate {
  index: number; // index in placed events array
  event: PlacedEvent;
  score: number;
}

/**
 * Find swappable recovery periods in the placed events list.
 *
 * Eligible: recovery or gap-filler events with P < CP and duration >= 60s.
 * Excluded: mandatory pre-event recovery, inter-sector transitions.
 */
function findSwapCandidates(
  placedEvents: PlacedEvent[],
  currentTimeS: number,
  athlete: FitnessSignature,
): SwapCandidate[] {
  const candidates: SwapCandidate[] = [];

  for (let i = 0; i < placedEvents.length; i++) {
    const event = placedEvents[i]!;
    const duration = event.end_s - event.start_s;
    const age = currentTimeS - event.start_s;

    // Skip events outside lookback window
    if (age > LOOKBACK_WINDOW_S) continue;

    // Skip too-short events
    if (duration < MIN_RECOVERY_DURATION_FOR_SWAP) continue;

    // Skip non-recovery/non-gap-filler events
    if (event.category !== "recovery" && event.category !== "steady") continue;

    // Skip mandatory pre-event and inter-sector recovery (never swappable)
    if (event.recovery_context === "pre-course-event") continue;
    if (event.recovery_context === "inter-sector") continue;

    // Skip if power >= CP (not a recovery period)
    if (event.power >= athlete.CP) continue;

    // Calculate priority score
    const durationScore = DURATION_WEIGHT * (duration / 60);
    const recencyScore = RECENCY_WEIGHT * (1 - age / LOOKBACK_WINDOW_S);
    const intensityScore = INTENSITY_WEIGHT * ((athlete.CP - event.power) / athlete.CP);
    const typeBonus = event.recovery_context === "gap-filler"
      ? TYPE_BONUS_GAP_FILLER
      : TYPE_BONUS_RECOVERY;

    const score = durationScore + recencyScore + intensityScore + typeBonus;

    candidates.push({ index: i, event, score });
  }

  // Sort by score descending (best candidates first)
  candidates.sort((a, b) => b.score - a.score);

  return candidates;
}

// ─── Swap Safety Validation ─────────────────────────────────────────────────

/**
 * Validate that a swap is safe to execute.
 */
function validateSwapSafety(
  candidate: SwapCandidate,
  replacementDuration: number,
  projectedXSS: number,
  targetXSS: number,
  projectedMPA: number,
  athlete: FitnessSignature,
): boolean {
  const candidateDuration = candidate.event.end_s - candidate.event.start_s;

  // 1. Duration fit check: replacement >= 80% of removed
  if (replacementDuration < DURATION_FIT_RATIO * candidateDuration) {
    return false;
  }

  // 2. MPA headroom check: MPA > CP + 15% range
  const minMPA = athlete.CP + 0.15 * (athlete.PP - athlete.CP);
  if (projectedMPA < minMPA) {
    return false;
  }

  // 3. Overshoot prevention: projected XSS < 115% of target
  if (projectedXSS > targetXSS * 1.15) {
    return false;
  }

  return true;
}

// ─── Public API ─────────────────────────────────────────────────────────────

export interface SmartSwapResult {
  swaps_executed: number;
  xss_delta: XSSBreakdown;
  details: Array<{
    removed_event_id: string;
    replacement_event_id: string;
    xss_gained: XSSBreakdown;
  }>;
}

/**
 * Check if Smart Swap should trigger.
 *
 * All conditions must be true:
 *   - Time remaining < 120s
 *   - Total XSS gap > 5
 *   - MPA headroom > 15%
 */
export function shouldTriggerSmartSwap(
  timeRemainingS: number,
  xssGap: XSSGap,
  state: OptState,
  athlete: FitnessSignature,
): boolean {
  if (timeRemainingS >= 120) return false;
  if (xssGap.total <= 5) return false;

  const headroom = (state.current_mpa - athlete.CP) / (athlete.PP - athlete.CP);
  if (headroom <= 0.15) return false;

  return true;
}

/**
 * Execute the Smart Swap process.
 *
 * Iterates up to MAX_SWAPS (3) times:
 *   1. Find best swap candidate
 *   2. Select replacement event based on gap priority
 *   3. Validate safety
 *   4. Execute swap (remove old, simulate new)
 *   5. Update XSS tracking
 *
 * Note: This is a simplified implementation that doesn't perform
 * actual timeline surgery (which would require re-simulating from
 * the swap point). Instead, it simulates the replacement event at
 * the current state and adjusts XSS accumulators accordingly.
 * This is an approximation that works because recovery XSS is minimal.
 */
export function executeSmartSwap(
  placedEvents: PlacedEvent[],
  state: OptState,
  athlete: FitnessSignature,
  difficulty: DifficultyOverlay,
  xssGap: XSSGap,
  xssTargetTotal: number,
  rng: SeededRng,
): SmartSwapResult {
  const result: SmartSwapResult = {
    swaps_executed: 0,
    xss_delta: { low: 0, high: 0, peak: 0, total: 0 },
    details: [],
  };

  let currentGap = { ...xssGap };
  let swapsExecuted = 0;

  while (swapsExecuted < MAX_SWAPS_PER_SECTOR && currentGap.total > 2) {
    // 1. Find best swap candidate
    const candidates = findSwapCandidates(
      placedEvents,
      state.current_time_s,
      athlete,
    );
    if (candidates.length === 0) break;

    const candidate = candidates[0]!;
    const removedDuration = candidate.event.end_s - candidate.event.start_s;

    // 2. Select replacement based on gap priority
    let targetCategory: "sprint" | "attack" | "surge" | "tempo";
    if (currentGap.peak > 2) {
      targetCategory = "sprint";
    } else if (currentGap.high > 5) {
      targetCategory = "attack";
    } else if (currentGap.high > 2) {
      targetCategory = "surge";
    } else {
      targetCategory = "tempo";
    }

    const selection = selectRaceEvent(
      targetCategory,
      state,
      athlete,
      difficulty,
      rng,
      { skipJitter: true }, // No jitter for swap replacements
    );

    if (!selection) break;

    // 3. Estimate replacement duration (use midpoint of event range,
    //    capped by removed duration)
    const midDuration = Math.round(
      (selection.event.duration_range_s[0] + selection.event.duration_range_s[1]) / 2,
    );
    const replacementDuration = Math.min(midDuration, removedDuration);

    // 4. Estimate XSS from replacement (approximate based on typical rates)
    // We'll use the removed event's XSS as baseline for the delta calculation
    const removedXSS = candidate.event.xss_contributed;

    // Estimate projected MPA after replacement (conservative)
    const mpaRange = athlete.PP - athlete.CP;
    const projectedMPADrop = (selection.actual_depletion_pct / 100) * mpaRange;
    const projectedMPA = state.current_mpa - projectedMPADrop;

    // Estimate new total XSS (current + typical event contribution - removed recovery)
    const estimatedNewXSS = state.sector_xss.total - removedXSS.total +
      (removedXSS.total + currentGap.total * 0.5); // Rough estimate

    // 5. Safety validation
    if (!validateSwapSafety(
      candidate,
      replacementDuration,
      estimatedNewXSS,
      xssTargetTotal,
      projectedMPA,
      athlete,
    )) {
      break;
    }

    // 6. Execute: adjust XSS accumulators
    // Subtract removed recovery's XSS
    state.sector_xss.low -= removedXSS.low;
    state.sector_xss.high -= removedXSS.high;
    state.sector_xss.peak -= removedXSS.peak;
    state.sector_xss.total -= removedXSS.total;

    // Simulate replacement event at current state
    const replacementResult = executeEvent(
      selection.actual_power,
      state,
      athlete,
      {
        event_id: selection.event.id,
        duration_mode: selection.event.duration_mode,
        duration_range_s: [
          selection.event.duration_range_s[0],
          Math.min(selection.event.duration_range_s[1], removedDuration),
        ],
        mpa_depletion_target_pct: selection.actual_depletion_pct,
      },
    );

    // If replacement was shorter, pad with easy recovery
    const padDuration = removedDuration - replacementResult.duration_s;
    if (padDuration > 0) {
      const padPower = Math.round(0.55 * athlete.CP);
      for (let s = 0; s < padDuration; s++) {
        simulateAndAccumulate(padPower, state, athlete);
      }
    }

    // Mark the original event as swapped
    candidate.event.termination_reason = "smart_swapped";

    // Track result
    const xssGained: XSSBreakdown = {
      low: replacementResult.xss_contributed.low - removedXSS.low,
      high: replacementResult.xss_contributed.high - removedXSS.high,
      peak: replacementResult.xss_contributed.peak - removedXSS.peak,
      total: replacementResult.xss_contributed.total - removedXSS.total,
    };

    result.details.push({
      removed_event_id: candidate.event.event_id,
      replacement_event_id: selection.event.id,
      xss_gained: xssGained,
    });

    result.xss_delta.low += xssGained.low;
    result.xss_delta.high += xssGained.high;
    result.xss_delta.peak += xssGained.peak;
    result.xss_delta.total += xssGained.total;

    // Update current gap
    currentGap.low -= xssGained.low;
    currentGap.high -= xssGained.high;
    currentGap.peak -= xssGained.peak;
    currentGap.total -= xssGained.total;

    swapsExecuted++;
  }

  result.swaps_executed = swapsExecuted;
  return result;
}
