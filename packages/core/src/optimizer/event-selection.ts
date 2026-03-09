/**
 * Event Selection Module (Step 3, filter + Step 7, variety)
 *
 * 5-step event selection filter:
 *   1. Category cooldown check
 *   2. Category filter (sprint/surge/attack/tempo)
 *   3. Difficulty filter (L1/L2/L3)
 *   4. MPA headroom check (current >= required + 10% safety)
 *   5. Weighted random selection with repetition penalty
 *
 * Source: Spec Section 9, Steps 3 + 7
 */
import type { FitnessSignature, DifficultyOverlay, XSSBreakdown } from "../types/index.js";
import type { OptState, RaceEventDef, EventCategory, EventHistoryEntry } from "./types.js";
import { RACE_EVENT_LIBRARY } from "./event-library.js";
import { SeededRng } from "../architect/rng.js";

// ─── Variety Constants ──────────────────────────────────────────────────────

/** Repetition penalty base (most recent same-event gets this weight reduction) */
const PENALTY_BASE = 0.55;

/** Minimum weight — never fully exclude */
const WEIGHT_FLOOR = 0.15;

/** Category cooldowns: minimum intervening supra-threshold events */
const CATEGORY_COOLDOWNS: Partial<Record<EventCategory, number>> = {
  sprint: 1,
  attack: 0,
  bridge: 1,
};

/** Intensity jitter range: ±0.03 IF for sub-threshold, ±3pp for MPA depletion */
const IF_JITTER_RANGE = 0.03;
const DEPLETION_JITTER_PP = 3;

// ─── Gap Classification ─────────────────────────────────────────────────────

export interface XSSGap {
  low: number;
  high: number;
  peak: number;
  total: number;
}

/**
 * Calculate XSS gap between targets and accumulated values.
 * Positive = undershoot (need more), negative = overshoot.
 */
export function calculateXSSGap(
  accumulated: XSSBreakdown,
  targets: XSSBreakdown,
): XSSGap {
  return {
    low: targets.low - accumulated.low,
    high: targets.high - accumulated.high,
    peak: targets.peak - accumulated.peak,
    total: targets.total - accumulated.total,
  };
}

/**
 * Determine which event category to target based on XSS gap.
 *
 * Decision tree (from spec Step 5):
 *   1. Total gap < 2 XSS → null (gap closed)
 *   2. Peak gap > 2 XSS → sprint or bridge
 *   3. High gap > 3 XSS AND high is significant vs low → attack or chase
 *   4. Low gap > 3 XSS → tempo or positioning (for variety)
 *   5. Mixed → category based on dominant gap component
 *
 * The high-gap check (step 3) now requires that high XSS deficit is significant
 * relative to the low deficit. When low gap dominates (e.g., gap.low=57 vs
 * gap.high=5.6), we prioritize tempo/positioning instead of chase. This prevents
 * the gap-fill loop from repeatedly selecting chase events that execute near CP
 * and can't deplete MPA, causing backtrack cascades.
 */
export function selectTargetCategory(gap: XSSGap): EventCategory | null {
  if (gap.total < 2) return null;

  // Priority: address the most underserved supra-threshold component first
  // BUT only when it's significant relative to the overall deficit.

  if (gap.peak > 2) {
    // Large peak deficit: sprint. Moderate: bridge for variety
    return gap.peak > 5 ? "sprint" : "bridge";
  }

  // Only prioritize high gap when it's significant relative to the low gap.
  // When low gap dominates (gap.low > 5× gap.high), the sector needs volume
  // (tempo/positioning), not near-threshold chase events that can't deplete MPA.
  if (gap.high > 3 && gap.low < gap.high * 5) {
    // Large high deficit: attack. Moderate: chase for variety
    return gap.high > 8 ? "attack" : "chase";
  }

  // Low XSS dominant — alternate between tempo and positioning for variety
  if (gap.low > 3) {
    // Use positioning for smaller gaps (adds race feel), tempo for larger
    return gap.low > 15 ? "tempo" : "positioning";
  }

  // Mixed gaps with significant supra-threshold deficit
  const highPeakGap = Math.max(0, gap.high) + Math.max(0, gap.peak);
  if (gap.total > 5 && highPeakGap / gap.total > 0.4) {
    return gap.peak > gap.high ? "sprint" : "chase";
  }

  // Default: positioning for small gaps (race-like feel), tempo for larger
  return gap.total > 8 ? "tempo" : "positioning";
}

// ─── Category Cooldown Check ────────────────────────────────────────────────

/**
 * Check if a category is currently on cooldown.
 * Scanned over supra-threshold events in recent history.
 */
function isCategoryOnCooldown(
  category: EventCategory,
  history: EventHistoryEntry[],
): boolean {
  const minGap = CATEGORY_COOLDOWNS[category];
  if (minGap === undefined) return false;

  // Count intervening supra-threshold events since last usage of this category
  let interveningCount = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i]!;
    // Skip recovery/steady events from cooldown tracking
    if (entry.category === "recovery" || entry.category === "steady") continue;

    if (entry.category === category) {
      return interveningCount < minGap;
    }
    interveningCount++;
  }

  // Category not found in history — no cooldown
  return false;
}

// ─── Repetition Penalty ─────────────────────────────────────────────────────

/**
 * Calculate the weight for a candidate event based on repetition penalty.
 *
 * For each history entry matching this event_id (most recent first):
 *   penalty = penalty_base ^ recency
 *   weight *= (1 - penalty)
 *
 * Weight is floored at WEIGHT_FLOOR.
 */
function calculateRepetitionWeight(
  eventId: string,
  history: EventHistoryEntry[],
): number {
  let weight = 1.0;

  // Scan history most-recent-first
  let recency = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i]!;
    // Only consider supra-threshold events for recency counting
    if (entry.category === "recovery" || entry.category === "steady") continue;

    recency++;
    if (entry.event_id === eventId) {
      const penalty = Math.pow(PENALTY_BASE, recency);
      weight *= (1 - penalty);
    }

    // Only scan last 15 supra-threshold events
    if (recency >= 15) break;
  }

  return Math.max(weight, WEIGHT_FLOOR);
}

// ─── MPA Headroom Check ─────────────────────────────────────────────────────

/**
 * Check if there is sufficient MPA headroom for an event.
 *
 * For supra-threshold events: current MPA must exceed the depletion target + 10% safety.
 * For sub-threshold events: always passes (no MPA depletion expected).
 */
function hasMPAHeadroom(
  event: RaceEventDef,
  state: OptState,
  athlete: FitnessSignature,
): boolean {
  if (event.duration_mode === "time_based") return true;

  // Calculate how much MPA drop the event targets
  const mpaRange = athlete.PP - athlete.CP;
  const targetDrop = (event.mpa_depletion_pct / 100) * mpaRange;
  const requiredMPA = athlete.CP + targetDrop * 1.1; // 10% safety margin

  return state.current_mpa >= requiredMPA;
}

// ─── 5-Step Filter ──────────────────────────────────────────────────────────

export interface EventSelectionResult {
  event: RaceEventDef;
  actual_power: number;
  actual_depletion_pct: number;
  jittered: boolean;
}

/**
 * Select a race event using the 5-step filter with category fallback.
 *
 * Tries the target category first, then related fallback categories.
 * For each category tried, applies the full filter pipeline:
 *   0. Category cooldown check
 *   1. Category filter
 *   2. Difficulty filter (L1/L2/L3 allowed)
 *   3. MPA headroom check
 *   4. Exclude previously failed events
 *   5. Weighted random selection with repetition penalty
 *
 * Fallback triggers when ANY filter step eliminates all candidates,
 * not just the category filter. This prevents the gap-fill loop from
 * getting stuck when events are backtracked and excluded (Step 4),
 * leaving the primary category empty.
 *
 * Returns null if no suitable event found across all categories.
 */
export function selectRaceEvent(
  targetCategory: EventCategory | null,
  state: OptState,
  athlete: FitnessSignature,
  difficulty: DifficultyOverlay,
  rng: SeededRng,
  options?: {
    /** Skip jitter (e.g., Smart Swap replacements) */
    skipJitter?: boolean;
    /** Specific category to override target */
    overrideCategory?: EventCategory;
  },
): EventSelectionResult | null {
  const category = options?.overrideCategory ?? targetCategory;
  if (category === null) return null;

  // Build list of categories to try: primary first, then fallbacks.
  // Each fallback list is ordered by relatedness to the primary category.
  const fallbackMap: Partial<Record<EventCategory, EventCategory[]>> = {
    sprint: ["bridge", "surge"],
    attack: ["chase", "surge"],
    surge: ["chase", "attack", "tempo"],
    tempo: ["positioning", "surge"],
    positioning: ["chase", "tempo"],
    chase: ["attack", "positioning", "surge", "tempo"],
    bridge: ["attack", "surge"],
  };
  const categoriesToTry = [category, ...(fallbackMap[category] ?? [])];

  for (const cat of categoriesToTry) {
    // Step 0: Category cooldown
    if (isCategoryOnCooldown(cat, state.event_history)) continue;

    // Step 1: Category filter
    let candidates = RACE_EVENT_LIBRARY.filter((e) => e.category === cat);
    if (candidates.length === 0) continue;

    // Step 2: Difficulty filter
    candidates = candidates.filter((e) =>
      e.allowed_difficulties.includes(difficulty.level),
    );
    if (candidates.length === 0) continue;

    // Step 3: MPA headroom check
    candidates = candidates.filter((e) => hasMPAHeadroom(e, state, athlete));
    if (candidates.length === 0) continue;

    // Step 4: Exclude previously failed events
    candidates = candidates.filter((e) => !state.excluded_events.has(e.id));
    if (candidates.length === 0) continue;

    // Step 5: Weighted random with repetition penalty
    const weights = candidates.map((e) =>
      calculateRepetitionWeight(e.id, state.event_history),
    );

    const totalWeight = weights.reduce((s, w) => s + w, 0);
    if (totalWeight <= 0) continue;

    let roll = rng.next() * totalWeight;
    let selectedIdx = 0;
    for (let i = 0; i < weights.length; i++) {
      roll -= weights[i]!;
      if (roll <= 0) {
        selectedIdx = i;
        break;
      }
    }

    const selected = candidates[selectedIdx]!;

    // Apply intensity jitter (Step 7)
    let actualPower: number;
    let actualDepletionPct: number;

    if (selected.duration_mode === "time_based") {
      // Sub-threshold: random IF from full range
      const randomIF = selected.if_range[0] +
        rng.next() * (selected.if_range[1] - selected.if_range[0]);
      actualPower = Math.round(randomIF * athlete.CP);
      actualDepletionPct = 0;
    } else {
      // Supra-threshold: random IF from full range + jitter on depletion target
      const randomIF = selected.if_range[0] +
        rng.next() * (selected.if_range[1] - selected.if_range[0]);
      actualPower = Math.round(randomIF * athlete.CP);
      // Clamp to IF range
      actualPower = Math.max(
        Math.round(selected.if_range[0] * athlete.CP),
        Math.min(Math.round(selected.if_range[1] * athlete.CP), actualPower),
      );

      let jitter = 0;
      if (!options?.skipJitter) {
        jitter = (rng.next() * 2 - 1) * DEPLETION_JITTER_PP;
      }
      actualDepletionPct = Math.max(
        5,
        Math.min(50, selected.mpa_depletion_pct + jitter),
      );
    }

    return {
      event: selected,
      actual_power: actualPower,
      actual_depletion_pct: actualDepletionPct,
      jittered: !options?.skipJitter,
    };
  }

  return null;
}

/**
 * Select a course event power level based on intensity hints, character,
 * and depletion target.
 *
 * For supra-threshold events (IF > 1.0), the power must be high enough
 * to achieve the depletion target within the duration range.
 *
 * Uses reverse-engineering from the Modified 3P model:
 *   target_depletion_pct = (PP - target_MPA) / (PP - CP) * 100
 *   W'_used = sqrt(target_depletion_pct/100) * HIE  (from squared model)
 *   Required power ≈ CP + W'_used / midpoint_duration
 *
 * The result is clamped to the event's intensity_range from the Architect.
 */
export function selectCourseEventPower(
  event: {
    intensity_range: [number, number];
    character: string;
    duration_range_s: [number, number];
  },
  athlete: FitnessSignature,
  rng: SeededRng,
  depletionTargetPct?: number,
): number {
  const [ifMin, ifMax] = event.intensity_range;

  // Random IF selection from the full provided range
  // The architect already narrows the range per-instance; here we sample uniformly
  const randomIF = ifMin + rng.next() * (ifMax - ifMin);
  let actualPower = Math.round(randomIF * athlete.CP);

  // For supra-threshold events: ensure minimum depletion is achievable
  // by enforcing a floor power based on character's depletion target
  if (ifMin >= 1.0 || ifMax > 1.0) {
    const targetPct = depletionTargetPct ?? getCourseEventDepletionTarget(event.character);
    const wpRequired = Math.sqrt(targetPct / 100) * athlete.HIE;
    const midDuration = (event.duration_range_s[0] + event.duration_range_s[1]) / 2;
    const requiredPower = athlete.CP + wpRequired / midDuration;
    // Only nudge up if random selection is below minimum for depletion
    actualPower = Math.max(actualPower, Math.round(requiredPower));
  }

  // Clamp to intensity range
  const minPower = Math.round(ifMin * athlete.CP);
  const maxPower = Math.round(ifMax * athlete.CP);
  actualPower = Math.max(minPower, Math.min(maxPower, actualPower));

  // Ensure power is above CP for supra-threshold events
  if (ifMin >= 1.0) {
    actualPower = Math.max(athlete.CP + 1, actualPower);
  }

  return actualPower;
}

/**
 * Get the MPA depletion target percentage for a course event
 * based on terrain character (from spec Step 3).
 *
 * | Character   | Depletion Target |
 * |-------------|-----------------|
 * | Punchy      | 35%             |
 * | Explosive   | 35%             |
 * | Grinder     | 25%             |
 * | Sustained   | 25%             |
 * | Mixed       | 30%             |
 */
export function getCourseEventDepletionTarget(character: string): number {
  switch (character) {
    case "punchy":
    case "explosive":
      return 35;
    case "grinder":
    case "sustained":
      return 25;
    case "mixed":
    default:
      return 30;
  }
}
