/**
 * Sector Processor
 *
 * Orchestrates the 4-phase sector processing:
 *   Phase 1: Course Events — Execute mandatory terrain features
 *   Phase 2: Gap-Filling — Fill remaining time with race events
 *   Phase 3: Smart Swap Check — Surgical XSS correction
 *   Phase 4: Sector Close — Final recovery + validation
 *
 * Source: Spec Section 9, Steps 3–8
 */
import type {
  FitnessSignature,
  DifficultyOverlay,
  CourseEvent,
  SectorSkeleton,
  CourseSkeleton,
  XSSBreakdown,
  SectorGrade,
} from "../types/index.js";
import type { OptState, PlacedEvent, TimelineFrame, EventHistoryEntry } from "./types.js";
import { captureSnapshot, restoreSnapshot, simulateAndAccumulate } from "./simulate.js";
import { calculateStrain } from "../physics/index.js";
import {
  executeAdaptiveRecovery,
  executeSpinRecovery,
} from "./recovery.js";
import {
  calculateXSSGap,
  selectTargetCategory,
  selectRaceEvent,
  selectCourseEventPower,
  getCourseEventDepletionTarget,
} from "./event-selection.js";
import {
  executeEvent,
  buildPlacedEvent,
  shouldBacktrack,
} from "./event-executor.js";
import { shouldTriggerSmartSwap, executeSmartSwap } from "./smart-swap.js";
import { SeededRng } from "../architect/rng.js";

// ─── Constants ──────────────────────────────────────────────────────────────

const MAX_GAP_FILL_EVENTS = 20;
const MAX_BACKTRACKS_PER_SECTOR = 3;
const FINAL_RECOVERY_RESERVE_S = 60;
const MAX_CONSECUTIVE_SELECTION_FAILURES = 3;

/** Cap individual tempo/time-based events to 8% of total workout duration.
 *  Forces fragmentation: long sectors get varied event sequences
 *  instead of one massive tempo block. */
const TEMPO_DURATION_CAP_FRACTION = 0.08;

/** MPA must recover to this fraction of PP before the next gap-fill event.
 *  Creates natural recovery valleys between fragments, mimicking real race dynamics. */
const MPA_RECOVERY_GATE_FRACTION = 0.98;

// ─── Sector Grade Classification ────────────────────────────────────────────

/**
 * Classify sector result: simple pass/fail.
 *
 * PASS criteria (all must hold):
 *   - Total XSS within ±20% of target
 *
 * Everything else → FAIL (optimizer will retry or regenerate).
 */
export function classifySectorResult(
  accumulated: XSSBreakdown,
  targets: XSSBreakdown,
): SectorGrade {
  const totalPct = targets.total > 0 ? (accumulated.total / targets.total) * 100 : 100;

  // Total XSS within ±20%
  if (totalPct < 80 || totalPct > 120) return "FAIL";

  return "PASS";
}

// ─── Sector Processor ───────────────────────────────────────────────────────

export interface SectorProcessResult {
  placed_events: PlacedEvent[];
  timeline_frames: TimelineFrame[];
  grade: SectorGrade;
  xss_actual: XSSBreakdown;
  warnings: string[];
  events_placed: number;
  events_backtracked: number;
  smart_swaps_executed: number;
  mpa_floor_breaches: number;
  duration_actual_s: number;
  ds_at_sector_end: number;
}

/**
 * Process a single sector through all 4 phases.
 */
export function processSector(
  sector: SectorSkeleton,
  state: OptState,
  skeleton: CourseSkeleton,
  rng: SeededRng,
): SectorProcessResult {
  const athlete = skeleton.athlete;
  const difficulty = skeleton.difficulty_overlay;
  const placedEvents: PlacedEvent[] = [];
  const allFrames: TimelineFrame[] = [];
  const warnings: string[] = [];
  let eventsBacktracked = 0;
  let mpaFloorBreaches = 0;
  let consecutiveSelectionFailures = 0;

  // Reset sector-level state
  state.sector_xss = { low: 0, high: 0, peak: 0, total: 0 };
  state.sector_elapsed_s = 0;
  state.events_completed = 0;
  state.gap_fill_events = 0;
  state.backtracks_this_sector = 0;
  state.excluded_events = new Set();
  state.event_history = [];

  const sectorDurationS = sector.duration_target_s;

  // Helper: remaining time in sector
  const timeRemaining = () => sectorDurationS - state.sector_elapsed_s;

  // ════════════════════════════════════════════════════════════════════════
  // PHASE 1: Course Events
  // ════════════════════════════════════════════════════════════════════════

  for (let ceIdx = 0; ceIdx < sector.course_events.length; ceIdx++) {
    const courseEvent = sector.course_events[ceIdx]!;
    // Check if we have enough time for this event
    if (timeRemaining() < 30) {
      warnings.push(
        `Time exhausted before course event ${courseEvent.event_id} (${timeRemaining()}s remaining)`,
      );
      break;
    }

    // MPA-gated execution: skip injected micro-events if MPA hasn't recovered enough
    if (courseEvent.is_injected) {
      const headroom = (state.current_mpa - athlete.CP) / (athlete.PP - athlete.CP);
      if (headroom < 0.55) {
        // MPA not recovered — skip this injected event, insert spin recovery instead
        const skipDurS = Math.round(
          (courseEvent.duration_range_s[0] + courseEvent.duration_range_s[1]) / 2,
        );
        const skipDur = Math.min(skipDurS, Math.max(0, timeRemaining() - 30));
        if (skipDur > 0) {
          const spinFrames = executeSpinRecovery(skipDur, state, athlete);
          const skipPlaced = buildPlacedEvent(
            {
              frames: spinFrames,
              duration_s: skipDur,
              power: Math.round(0.55 * athlete.CP),
              xss_contributed: { low: 0, high: 0, peak: 0, total: 0 },
              mpa_at_start: spinFrames[0]?.mpa ?? state.current_mpa,
              mpa_at_end: state.current_mpa,
              terminated_early: false,
              termination_reason: "injected_event_skipped",
              depletion_achieved: 0,
              depletion_target: 0,
            },
            `skipped_${courseEvent.event_id}`,
            "recovery",
            "recovery",
            false,
            state.current_time_s - skipDur,
            "gap-filler",
          );
          placedEvents.push(skipPlaced);
          allFrames.push(...spinFrames);
        }
        continue;
      }
    }

    // Pre-course-event recovery: ensure MPA headroom before terrain features.
    // Supra-threshold climbs (mpa_driven) need higher headroom to avoid
    // power clamping; sub-threshold events need less.
    const preCourseHeadroom = (state.current_mpa - athlete.CP) / (athlete.PP - athlete.CP);
    const isSupraThreshold = courseEvent.duration_mode === "mpa_driven"
      || (courseEvent.intensity_range[0] >= 1.0);
    const headroomThreshold = isSupraThreshold ? 0.85 : 0.70;
    if (preCourseHeadroom < headroomThreshold && timeRemaining() > FINAL_RECOVERY_RESERVE_S + 30) {
      const recoveryResult = executeAdaptiveRecovery(
        "pre-course-event",
        courseEvent,
        state,
        athlete,
        difficulty,
        Math.min(timeRemaining() - 30, 300), // cap at 5 min
      );
      if (recoveryResult.frames.length > 0) {
        const recoveryPlaced = buildPlacedEvent(
          {
            frames: recoveryResult.frames,
            duration_s: recoveryResult.duration_s,
            power: recoveryResult.recovery_power,
            xss_contributed: {
              low: 0, high: 0, peak: 0, total: 0, // approximation for recovery
            },
            mpa_at_start: recoveryResult.mpa_before,
            mpa_at_end: recoveryResult.mpa_after,
            terminated_early: false,
            termination_reason: recoveryResult.termination_reason,
            depletion_achieved: 0,
            depletion_target: 0,
          },
          `recovery_pre_${courseEvent.event_id}`,
          "recovery",
          "recovery",
          false,
          state.current_time_s - recoveryResult.duration_s,
          "pre-course-event",
        );
        // XSS from recovery is already accumulated via simulateAndAccumulate
        // Recalculate from state
        recoveryPlaced.xss_contributed = calculateRecoveryXSS(
          recoveryResult.frames,
          state.sector_xss,
          recoveryResult.duration_s,
        );
        placedEvents.push(recoveryPlaced);
        allFrames.push(...recoveryResult.frames);
        if (recoveryResult.warnings.length > 0) {
          warnings.push(...recoveryResult.warnings);
        }
      }
    }

    // Capture snapshot before event execution (for backtracking)
    const snapshot = captureSnapshot(state, allFrames.length);
    const startTime = state.current_time_s;

    // Select power and depletion target for course event
    let eventPower = selectCourseEventPower(courseEvent, athlete, rng);
    const depletionTarget = getCourseEventDepletionTarget(courseEvent.character);

    // MPA-aware power clamping: if headroom is low, reduce power to prevent
    // MPA floor breach. Course events are immutable terrain — we execute them
    // at lower intensity rather than skipping them.
    if (eventPower > athlete.CP) {
      const headroom = state.current_mpa - state.mpa_floor;
      // If MPA is within 20% of the floor relative to (PP - floor),
      // clamp power down toward CP+1 to stay safely above the floor
      const safeRange = athlete.PP - state.mpa_floor;
      if (safeRange > 0 && headroom < safeRange * 0.20) {
        // Scale power linearly: at 0% headroom → CP+1, at 20% → full power
        const t = Math.max(0, headroom / (safeRange * 0.20));
        const clampedPower = Math.round(athlete.CP + 1 + t * (eventPower - athlete.CP - 1));
        if (clampedPower < eventPower) {
          eventPower = clampedPower;
        }
      }
    }

    // Cap course event max duration to remaining sector time to prevent sector overshoot.
    // Preserves minimum duration — only the max is reduced when time is tight.
    const durationMode = courseEvent.duration_mode ?? "mpa_driven";
    const courseDurMax = Math.min(
      courseEvent.duration_range_s[1],
      Math.max(courseEvent.duration_range_s[0], timeRemaining() - FINAL_RECOVERY_RESERVE_S),
    );
    const courseDurRange: [number, number] = [courseEvent.duration_range_s[0], courseDurMax];

    // Execute the course event
    const eventResult = executeEvent(eventPower, state, athlete, {
      event_id: courseEvent.event_id,
      duration_mode: durationMode,
      duration_range_s: courseDurRange,
      mpa_depletion_target_pct: depletionTarget,
      ...(durationMode === "time_based" && {
        computed_duration_s:
          (courseDurRange[0] + courseDurRange[1]) / 2,
      }),
    });

    // Check for backtracking — course events are protected (only MPA floor breach)
    const btDecision = shouldBacktrack(
      eventResult,
      state,
      sector.xss_targets.total,
      true, // isCourseEvent
    );

    if (btDecision.backtrack && state.backtracks_this_sector < MAX_BACKTRACKS_PER_SECTOR) {
      // Rollback
      restoreSnapshot(state, snapshot);
      allFrames.length = snapshot.timeline_length;
      eventsBacktracked++;
      state.backtracks_this_sector++;

      if (eventResult.termination_reason === "mpa_floor_breach") {
        mpaFloorBreaches++;
      }

      // Replace with recovery
      const backtrackRecovery = executeAdaptiveRecovery(
        "backtrack",
        null,
        state,
        athlete,
        difficulty,
        timeRemaining(),
        { target_mpa_pct: 80, min_duration: eventResult.duration_s },
      );
      const btPlaced = buildPlacedEvent(
        {
          frames: backtrackRecovery.frames,
          duration_s: backtrackRecovery.duration_s,
          power: backtrackRecovery.recovery_power,
          xss_contributed: { low: 0, high: 0, peak: 0, total: 0 },
          mpa_at_start: backtrackRecovery.mpa_before,
          mpa_at_end: backtrackRecovery.mpa_after,
          terminated_early: false,
          termination_reason: backtrackRecovery.termination_reason,
          depletion_achieved: 0,
          depletion_target: 0,
        },
        `backtrack_${courseEvent.event_id}`,
        "recovery",
        "recovery",
        false,
        state.current_time_s - backtrackRecovery.duration_s,
        "backtrack",
      );
      placedEvents.push(btPlaced);
      allFrames.push(...backtrackRecovery.frames);
      warnings.push(
        `Backtracked course event ${courseEvent.event_id}: ${btDecision.strategy}`,
      );
    } else {
      // Accept the event
      const placed = buildPlacedEvent(
        eventResult,
        courseEvent.event_id,
        courseEvent.event_type,
        "climb",
        true,
        startTime,
      );
      placedEvents.push(placed);
      allFrames.push(...eventResult.frames);

      // Record in event history
      state.event_history.push({
        event_id: courseEvent.event_id,
        category: "climb",
        placed_at_s: startTime,
        duration_s: eventResult.duration_s,
        intensity_actual: eventResult.power / athlete.CP,
      });
      state.events_completed++;

      if (eventResult.terminated_early) {
        if (eventResult.termination_reason === "mpa_floor_breach") {
          mpaFloorBreaches++;
        }
        warnings.push(
          `Course event ${courseEvent.event_id} terminated early: ${eventResult.termination_reason}`,
        );
      }

      // Mandatory post-course-event recovery: enforce the physical distance
      // between terrain features. Course events represent real landmarks on the
      // race route; min_recovery_s reflects the scaled travel time between them.
      // This gap is inserted regardless of MPA headroom.
      // Only for physical terrain (not injected, not technical ramp steps).
      // Skip for the last course event in the sector — no next terrain to gap to.
      // xssr_range is only present on RaceConfig-sourced events (physical terrain
      // with scaled gaps). Blueprint events use adaptive pre-recovery instead.
      const isPhysicalTerrain = !courseEvent.is_injected && courseEvent.xssr_range != null;
      const isLastCourseEvent = ceIdx === sector.course_events.length - 1;
      if (isPhysicalTerrain && !isLastCourseEvent && courseEvent.min_recovery_s > 0 && timeRemaining() > 30) {
        const mandatoryGapS = Math.min(
          courseEvent.min_recovery_s,
          Math.max(0, timeRemaining() - 30), // leave at least 30s for next event
        );
        if (mandatoryGapS > 0) {
          const gapFrames = executeSpinRecovery(mandatoryGapS, state, athlete);
          const gapPlaced = buildPlacedEvent(
            {
              frames: gapFrames,
              duration_s: mandatoryGapS,
              power: Math.round(difficulty.recovery_intensity.if_range[0] * athlete.CP),
              xss_contributed: { low: 0, high: 0, peak: 0, total: 0 },
              mpa_at_start: gapFrames[0]?.mpa ?? state.current_mpa,
              mpa_at_end: state.current_mpa,
              terminated_early: false,
              termination_reason: "mandatory_gap",
              depletion_achieved: 0,
              depletion_target: 0,
            },
            `gap_after_${courseEvent.event_id}`,
            "recovery",
            "recovery",
            false,
            state.current_time_s - mandatoryGapS,
            "post-course-event",
          );
          gapPlaced.xss_contributed = calculateRecoveryXSS(
            gapFrames,
            state.sector_xss,
            mandatoryGapS,
          );
          placedEvents.push(gapPlaced);
          allFrames.push(...gapFrames);
        }
      }
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  // PHASE 2: Gap-Filling
  // ════════════════════════════════════════════════════════════════════════

  consecutiveSelectionFailures = 0;

  // Dynamically estimate XSS/s for the closing phase using current MPA state.
  // With fatigued MPA (typical mid-sector), k_strain is elevated, so spin/tempo
  // generates more XSS than a fresh-state estimate predicts.
  // Use the spin power (0.55×CP) as baseline — the closing phase will use this
  // when the gap is closed, and tempo (higher) when gap remains.
  const estimateClosingXssPerSecond = () => {
    const spinPower = Math.round(0.55 * athlete.CP);
    const { strain_rate } = calculateStrain(spinPower, state.current_mpa, athlete);
    const norm = (athlete.PP / (athlete.CP * athlete.CP)) * (100 / 3600);
    // Use 1.2× the spin rate to conservatively account for the closing phase
    // using moderate tempo power when gap remains. The dynamic closing phase
    // will adjust power second-by-second to hit the target precisely.
    return strain_rate * norm * 1.2;
  };

  while (
    state.gap_fill_events < MAX_GAP_FILL_EVENTS &&
    timeRemaining() > FINAL_RECOVERY_RESERVE_S + 30 && // need ~30s for a short event
    consecutiveSelectionFailures < MAX_CONSECUTIVE_SELECTION_FAILURES
  ) {
    const gap = calculateXSSGap(state.sector_xss, sector.xss_targets);

    // Check overshoot: if total XSS already exceeds target, stop immediately
    if (state.sector_xss.total > sector.xss_targets.total) {
      warnings.push("Gap-filling stopped: XSS target reached");
      break;
    }

    // Tempo fragmentation: when significant time remains, keep placing varied events
    // instead of deferring to the closing phase (which creates one massive tempo block).
    // Only trust the closing estimate when remaining time is short (< 2 tempo caps).
    const tempoCapS = Math.round(skeleton.workout_duration_s * TEMPO_DURATION_CAP_FRACTION);
    const significantTimeRemaining = timeRemaining() > tempoCapS * 2;

    if (!significantTimeRemaining) {
      // Short remaining: use closing estimate to decide when to stop
      const closingXssPerS = estimateClosingXssPerSecond();
      const closingEstimate = Math.max(0, timeRemaining() - 30) * closingXssPerS;
      const effectiveGap = gap.total - closingEstimate;
      if (effectiveGap < 2) break;

      // Check if all component gaps are closed
      if (gap.high <= 0 && gap.peak <= 0 && gap.low <= 2) {
        break;
      }
    } else {
      // Significant time remaining: only stop if actual XSS gap is closed
      if (gap.total < 2) break;
    }

    // Determine target category from gap
    const targetCategory = selectTargetCategory(gap);
    if (targetCategory === null) break;

    // Select race event
    const selection = selectRaceEvent(
      targetCategory,
      state,
      athlete,
      difficulty,
      rng,
    );

    if (!selection) {
      consecutiveSelectionFailures++;
      continue;
    }
    consecutiveSelectionFailures = 0;

    // MPA Recovery Gate: ensure MPA has recovered to ≥98% of PP before each gap-fill event.
    // This creates natural recovery valleys between fragments, mimicking real race dynamics
    // where the peloton eases off between surges, attacks, and pace changes.
    const mpaGateThreshold = MPA_RECOVERY_GATE_FRACTION * athlete.PP;
    if (
      state.current_mpa < mpaGateThreshold &&
      timeRemaining() > FINAL_RECOVERY_RESERVE_S + 90
    ) {
      // Compute target_mpa_pct equivalent of 98% PP for the recovery system
      const gateMpaPct = ((mpaGateThreshold - athlete.CP) / (athlete.PP - athlete.CP)) * 100;
      // Leave room for the upcoming event + final reserve after recovery
      const maxRecoveryTimeS = Math.min(
        timeRemaining() - FINAL_RECOVERY_RESERVE_S - 30,
        600,
      );
      if (maxRecoveryTimeS > 10) {
        const recoveryResult = executeAdaptiveRecovery(
          "pre-race-event",
          null,
          state,
          athlete,
          difficulty,
          maxRecoveryTimeS,
          { target_mpa_pct: gateMpaPct },
        );
        if (recoveryResult.frames.length > 0) {
          const recoveryPlaced = buildPlacedEvent(
            {
              frames: recoveryResult.frames,
              duration_s: recoveryResult.duration_s,
              power: recoveryResult.recovery_power,
              xss_contributed: { low: 0, high: 0, peak: 0, total: 0 },
              mpa_at_start: recoveryResult.mpa_before,
              mpa_at_end: recoveryResult.mpa_after,
              terminated_early: false,
              termination_reason: recoveryResult.termination_reason,
              depletion_achieved: 0,
              depletion_target: 0,
            },
            `recovery_pre_gap_${state.gap_fill_events}`,
            "recovery",
            "recovery",
            false,
            state.current_time_s - recoveryResult.duration_s,
            "pre-race-event",
          );
          placedEvents.push(recoveryPlaced);
          allFrames.push(...recoveryResult.frames);
        }
      }
    }

    // Re-check time budget after recovery — break if insufficient for event + close
    if (timeRemaining() < FINAL_RECOVERY_RESERVE_S + 30) break;

    // Capture snapshot before gap-fill event
    const snapshot = captureSnapshot(state, allFrames.length);
    const startTime = state.current_time_s;

    // Cap max duration to remaining sector time to prevent sector overshoot
    let eventDurationRange = selection.event.duration_range_s;
    let computedDuration: number | undefined;
    const maxAvailable = timeRemaining() - FINAL_RECOVERY_RESERVE_S - 10;

    if (selection.event.duration_mode === "time_based") {
      // Cap individual tempo events to 8% of total workout duration to force fragmentation.
      // Long sectors get varied event sequences instead of one massive tempo block.
      const tempoCapS = Math.round(skeleton.workout_duration_s * TEMPO_DURATION_CAP_FRACTION);
      const cappedMax = Math.min(tempoCapS, maxAvailable);
      eventDurationRange = [
        selection.event.duration_range_s[0],
        Math.max(selection.event.duration_range_s[0], cappedMax),
      ];
      computedDuration = Math.max(selection.event.duration_range_s[0], cappedMax);
    } else {
      // MPA-driven events: cap max duration to time remaining to prevent sector overshoot
      const cappedMax = Math.min(selection.event.duration_range_s[1], Math.max(30, maxAvailable));
      eventDurationRange = [selection.event.duration_range_s[0], cappedMax];
    }

    // Execute the gap-fill event
    const eventResult = executeEvent(
      selection.actual_power,
      state,
      athlete,
      {
        event_id: selection.event.id,
        duration_mode: selection.event.duration_mode,
        duration_range_s: eventDurationRange,
        mpa_depletion_target_pct: selection.actual_depletion_pct,
        computed_duration_s: computedDuration,
      },
    );

    // Check for backtracking — gap-fill events can be backtracked freely.
    // Pass athlete so near-threshold events (power ≈ CP) aren't penalized
    // for failing to deplete MPA — depletion isn't physically achievable there.
    const btDecision = shouldBacktrack(
      eventResult,
      state,
      sector.xss_targets.total,
      false, // not a course event
      athlete,
    );

    if (btDecision.backtrack && state.backtracks_this_sector < MAX_BACKTRACKS_PER_SECTOR) {
      // Rollback
      restoreSnapshot(state, snapshot);
      allFrames.length = snapshot.timeline_length;
      eventsBacktracked++;
      state.backtracks_this_sector++;

      if (eventResult.termination_reason === "mpa_floor_breach") {
        mpaFloorBreaches++;
      }

      // Exclude the failed event and try again
      state.excluded_events.add(selection.event.id);

      if (btDecision.strategy === "REPLACE_WITH_RECOVERY") {
        // Insert recovery instead
        const btRecovery = executeAdaptiveRecovery(
          "backtrack",
          null,
          state,
          athlete,
          difficulty,
          timeRemaining(),
        );
        const btPlaced = buildPlacedEvent(
          {
            frames: btRecovery.frames,
            duration_s: btRecovery.duration_s,
            power: btRecovery.recovery_power,
            xss_contributed: { low: 0, high: 0, peak: 0, total: 0 },
            mpa_at_start: btRecovery.mpa_before,
            mpa_at_end: btRecovery.mpa_after,
            terminated_early: false,
            termination_reason: btRecovery.termination_reason,
            depletion_achieved: 0,
            depletion_target: 0,
          },
          `backtrack_gap_${state.gap_fill_events}`,
          "recovery",
          "recovery",
          false,
          state.current_time_s - btRecovery.duration_s,
          "backtrack",
        );
        placedEvents.push(btPlaced);
        allFrames.push(...btRecovery.frames);
      }

      // Backtracked events count toward gap-fill limit
      state.gap_fill_events++;
      continue;
    }

    // If max backtracks reached and we're in trouble, fill with Z2
    if (state.backtracks_this_sector >= MAX_BACKTRACKS_PER_SECTOR &&
        eventResult.terminated_early) {
      warnings.push("Max backtracks reached — filling remainder with Zone 2");
      // Rollback the failed event
      restoreSnapshot(state, snapshot);
      allFrames.length = snapshot.timeline_length;
      break;
    }

    // Accept the event
    const placed = buildPlacedEvent(
      eventResult,
      selection.event.id,
      selection.event.name,
      selection.event.category,
      false,
      startTime,
    );
    placedEvents.push(placed);
    allFrames.push(...eventResult.frames);

    // Record in history
    state.event_history.push({
      event_id: selection.event.id,
      category: selection.event.category,
      placed_at_s: startTime,
      duration_s: eventResult.duration_s,
      intensity_actual: eventResult.power / athlete.CP,
    });

    // Count all gap-fill events (tempo and supra-threshold) toward the limit.
    // With tempo fragmentation, each short block counts as one event.
    state.gap_fill_events++;
    state.events_completed++;

    // Post-event recovery: only when MPA is critically depleted
    // Skip recovery if MPA headroom is still above 30% — push through with moderate MPA
    const postMpaHeadroom = (state.current_mpa - athlete.CP) / (athlete.PP - athlete.CP);
    if (
      postMpaHeadroom < 0.30 &&
      timeRemaining() > FINAL_RECOVERY_RESERVE_S + 30
    ) {
      const postRecovery = executeAdaptiveRecovery(
        "gap-filler",
        null,
        state,
        athlete,
        difficulty,
        Math.min(timeRemaining() - FINAL_RECOVERY_RESERVE_S, 90), // cap at 90s
      );
      if (postRecovery.frames.length > 0) {
        const recovPlaced = buildPlacedEvent(
          {
            frames: postRecovery.frames,
            duration_s: postRecovery.duration_s,
            power: postRecovery.recovery_power,
            xss_contributed: { low: 0, high: 0, peak: 0, total: 0 },
            mpa_at_start: postRecovery.mpa_before,
            mpa_at_end: postRecovery.mpa_after,
            terminated_early: false,
            termination_reason: postRecovery.termination_reason,
            depletion_achieved: 0,
            depletion_target: 0,
          },
          `recovery_post_gap_${state.gap_fill_events}`,
          "recovery",
          "recovery",
          false,
          state.current_time_s - postRecovery.duration_s,
          "gap-filler",
        );
        placedEvents.push(recovPlaced);
        allFrames.push(...postRecovery.frames);
      }
    }
  }

  if (state.gap_fill_events >= MAX_GAP_FILL_EVENTS) {
    warnings.push(`Max gap-fill events reached (${MAX_GAP_FILL_EVENTS})`);
  }
  if (consecutiveSelectionFailures >= MAX_CONSECUTIVE_SELECTION_FAILURES) {
    warnings.push("No suitable gap-fill events available after 3 consecutive failures");
  }

  // ════════════════════════════════════════════════════════════════════════
  // PHASE 3: Smart Swap Check
  // ════════════════════════════════════════════════════════════════════════

  const gap = calculateXSSGap(state.sector_xss, sector.xss_targets);

  if (shouldTriggerSmartSwap(timeRemaining(), gap, state, athlete)) {
    const swapResult = executeSmartSwap(
      placedEvents,
      state,
      athlete,
      difficulty,
      gap,
      sector.xss_targets.total,
      rng,
    );

    if (swapResult.swaps_executed > 0) {
      warnings.push(
        `Smart Swap: ${swapResult.swaps_executed} swap(s) executed, XSS delta: ${swapResult.xss_delta.total.toFixed(1)}`,
      );
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  // PHASE 4: Sector Close
  // ════════════════════════════════════════════════════════════════════════

  // Fill remaining time with dynamic power selection:
  // - Check XSS gap every second and adjust power accordingly
  // - Switch to easy spin (0.55×CP) as soon as target is reached
  // - This prevents the overshoot caused by fixed-power closing
  const remaining = timeRemaining();
  if (remaining > 0) {
    const spinPower = Math.round(0.55 * athlete.CP);
    const closingFrames: TimelineFrame[] = [];
    const startTimeClosing = state.current_time_s;

    for (let s = 0; s < remaining; s++) {
      const currentGap = sector.xss_targets.total - state.sector_xss.total;

      // Dynamic power selection based on real-time XSS gap
      let closingPower: number;
      if (currentGap > 10) {
        closingPower = Math.round(0.88 * athlete.CP);
      } else if (currentGap > 5) {
        closingPower = Math.round(0.80 * athlete.CP);
      } else if (currentGap > 2) {
        closingPower = Math.round(0.70 * athlete.CP);
      } else {
        // Target reached or overshot — use minimal spin
        closingPower = spinPower;
      }

      closingFrames.push(simulateAndAccumulate(closingPower, state, athlete));
    }

    // Determine event label from gap at start of closing phase
    const closingStartGap = sector.xss_targets.total - (state.sector_xss.total -
      closingFrames.reduce((sum, f) => sum, 0)); // approximate: was there a gap?
    const usedTempo = closingFrames.length > 0 &&
      closingFrames[0]!.power > spinPower + 10;

    const finalPlaced = buildPlacedEvent(
      {
        frames: closingFrames,
        duration_s: remaining,
        power: spinPower, // average power (approximate)
        xss_contributed: { low: 0, high: 0, peak: 0, total: 0 },
        mpa_at_start: closingFrames[0]?.mpa ?? state.current_mpa,
        mpa_at_end: state.current_mpa,
        terminated_early: false,
        termination_reason: "sector_close",
        depletion_achieved: 0,
        depletion_target: 0,
      },
      `final_close_sector_${sector.sector_id}`,
      usedTempo ? "tempo" : "recovery",
      usedTempo ? "tempo" : "recovery",
      false,
      startTimeClosing,
      "gap-filler",
    );
    placedEvents.push(finalPlaced);
    allFrames.push(...closingFrames);
  }

  // Classify result
  const grade = classifySectorResult(state.sector_xss, sector.xss_targets);

  return {
    placed_events: placedEvents,
    timeline_frames: allFrames,
    grade,
    xss_actual: { ...state.sector_xss },
    warnings,
    events_placed: state.events_completed,
    events_backtracked: eventsBacktracked,
    smart_swaps_executed: 0, // TODO: track from smart swap result
    mpa_floor_breaches: mpaFloorBreaches,
    duration_actual_s: state.sector_elapsed_s,
    ds_at_sector_end: state.ds_ewma,
  };
}

// ─── Helper ─────────────────────────────────────────────────────────────────

/**
 * Calculate XSS contributed during recovery frames.
 * Recovery XSS was already accumulated in state by simulateAndAccumulate,
 * so we derive it from the state delta.
 */
function calculateRecoveryXSS(
  _frames: TimelineFrame[],
  _sectorXss: XSSBreakdown,
  _duration: number,
): XSSBreakdown {
  // Recovery XSS is minimal and already tracked in state.
  // Return zeros here since the actual accumulation happened in simulateAndAccumulate.
  return { low: 0, high: 0, peak: 0, total: 0 };
}
