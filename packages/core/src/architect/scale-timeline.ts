/**
 * Timeline Scaling Algorithm
 *
 * Flattens all obstacles from a RaceConfig into chronological order,
 * optionally selects a subset that fits the target duration (feature budgeting),
 * then scales durations to fit a target workout duration.
 *
 * Rules:
 *   - Neutral start is fixed (not scaled)
 *   - Feature budgeting: per-sector budget based on duration, priority by peak IF
 *   - Obstacle durations: scaled by g_scale, clamped to 45s minimum
 *   - Gaps: remaining time distributed proportionally by base gap ratios
 *   - IF and XSSR ranges are NOT scaled
 *
 * Source: references/Race_architect_concept.md (Python algorithm)
 */
import type { RaceConfig, ObstacleDefinition } from "../types/index.js";
import { SeededRng } from "./rng.js";

// ─── Types ─────────────────────────────────────────────────────────────────

export interface ScaledTimelineItem {
  type: "event" | "gap" | "climb" | "cobble" | "gravel";
  name: string;
  start_time_min: number;
  end_time_min: number;
  duration_min: number;
  sector_id?: number;
  /** Scaled duration range for obstacles [min, max] in minutes */
  duration_range_scaled_min?: [number, number];
  /** Original obstacle definition reference */
  obstacle?: ObstacleDefinition;
}

// ─── Internal sequence item ────────────────────────────────────────────────

interface SequenceItem {
  type: "event" | "gap" | "climb" | "cobble" | "gravel";
  name: string;
  base_dur: number;
  base_range?: [number, number];
  is_fixed: boolean;
  sector_id?: number;
  obstacle?: ObstacleDefinition;
  scaled_dur?: number;
  scaled_range?: [number, number];
}

// ─── Public API ────────────────────────────────────────────────────────────

/**
 * Scale a race config timeline to fit a target workout duration.
 *
 * @param config - Full race configuration with sectors and obstacles
 * @param targetDurationMin - Target workout duration in minutes
 * @param minEffortMin - Minimum obstacle duration in minutes (default 0.75 = 45s)
 * @param rng - Optional seeded RNG for deterministic shuffling/sampling
 * @param minGapMin - Minimum recovery gap in minutes (from difficulty overlay).
 *                    When provided, enables feature budgeting: per-sector selection
 *                    of obstacles that fit within the target duration. When omitted,
 *                    all obstacles are kept (backward compatible).
 * @returns Ordered timeline with start/end times for every item
 */
export function scaleTimeline(
  config: RaceConfig,
  targetDurationMin: number,
  minEffortMin: number = 0.75,
  rng?: SeededRng,
  minGapMin?: number,
): ScaledTimelineItem[] {
  // 1. Flatten all obstacles across sectors into chronological order
  //    (with optional shuffle within sectors for workout variety)
  const allItems = flattenObstacles(config, rng);

  // 1b. Select features that fit within duration budget (if minGapMin provided)
  const items = minGapMin !== undefined
    ? selectFeatures(allItems, {
        targetDurationMin,
        sectors: config.sectors,
        minEffortMin,
        minGapMin,
      })
    : allItems;

  // 2. Build the base chronological sequence
  //    (with random duration sampling from ranges)
  const sequence = buildBaseSequence(config, items, rng);

  // 3. Scale elements
  applyScaling(sequence, config.total_duration_min, targetDurationMin, minEffortMin, minGapMin);

  // 4. Compile the final timed timeline
  return compileTimeline(sequence);
}

// ─── Step 1: Flatten obstacles ─────────────────────────────────────────────

interface FlatObstacle {
  type: "climb" | "cobble" | "gravel";
  sector_id: number;
  obstacle: ObstacleDefinition;
}

function flattenObstacles(config: RaceConfig, rng?: SeededRng): FlatObstacle[] {
  const items: FlatObstacle[] = [];

  for (const sector of config.sectors) {
    // Collect all obstacles in this sector
    const sectorObstacles: Array<{
      type: "climb" | "cobble" | "gravel";
      obstacle: ObstacleDefinition;
    }> = [];

    for (const climb of sector.climbs) {
      sectorObstacles.push({ type: "climb", obstacle: climb });
    }
    for (const cobble of sector.cobbles) {
      sectorObstacles.push({ type: "cobble", obstacle: cobble });
    }
    for (const gravel of sector.gravel ?? []) {
      sectorObstacles.push({ type: "gravel", obstacle: gravel });
    }

    // Sort by feature_order to restore race-accurate chronological ordering.
    // The converter splits features into typed arrays, losing original order;
    // feature_order preserves the position from the JSON features[] array.
    sectorObstacles.sort((a, b) =>
      (a.obstacle.feature_order ?? 0) - (b.obstacle.feature_order ?? 0),
    );

    // Race route is immutable: if feature_order is present, the order reflects
    // the actual course and must not be shuffled. Workout variety comes from
    // feature selection (budgeting), power/duration sampling, and gap-fill tactics.
    // Only shuffle for legacy configs that lack feature_order.
    const hasFeatureOrder = sectorObstacles.some(
      (o) => o.obstacle.feature_order !== undefined,
    );

    if (rng && sectorObstacles.length > 1 && !hasFeatureOrder) {
      // Legacy configs without feature_order: full shuffle for backward compat
      const shuffled = rng.shuffle(sectorObstacles);
      for (let i = 0; i < sectorObstacles.length; i++) {
        sectorObstacles[i] = shuffled[i]!;
      }
    }

    for (const obs of sectorObstacles) {
      items.push({ type: obs.type, sector_id: sector.id, obstacle: obs.obstacle });
    }
  }

  return items;
}

// ─── Step 1b: Select features that fit within duration budget ─────────────

interface SelectionConfig {
  targetDurationMin: number;
  sectors: Array<{
    id: number;
    duration_share: number;
    events?: Array<{ name: string; duration_min: number }>;
  }>;
  minEffortMin: number;
  minGapMin: number;
}

/** Type weights for priority scoring: climbs are most iconic */
const TYPE_WEIGHT: Record<string, number> = {
  climb: 1.2,
  cobble: 1.0,
  gravel: 0.9,
};

/**
 * Select a subset of obstacles that fit within the target duration.
 *
 * For each sector, computes a budget (max features that fit given the sector's
 * time share, minimum effort duration, and minimum recovery gap). If a sector
 * has more features than its budget allows, keeps the highest-priority ones
 * (ranked by peak IF × type weight). Guarantees at least 1 feature per sector.
 *
 * Preserves the original (shuffled) ordering of kept features.
 */
function selectFeatures(
  flatItems: FlatObstacle[],
  cfg: SelectionConfig,
): FlatObstacle[] {
  const { targetDurationMin, sectors, minEffortMin, minGapMin } = cfg;

  // Group flat items by sector_id, preserving insertion order
  const bySector = new Map<number, Array<{ item: FlatObstacle; globalIndex: number }>>();
  for (let i = 0; i < flatItems.length; i++) {
    const item = flatItems[i]!;
    let list = bySector.get(item.sector_id);
    if (!list) {
      list = [];
      bySector.set(item.sector_id, list);
    }
    list.push({ item, globalIndex: i });
  }

  // For each sector, compute budget and select features
  const selected: Array<{ item: FlatObstacle; globalIndex: number }> = [];

  for (const sectorConfig of sectors) {
    const sectorItems = bySector.get(sectorConfig.id);
    if (!sectorItems || sectorItems.length === 0) continue;

    // Sector time budget in minutes
    let sectorBudgetMin = targetDurationMin * sectorConfig.duration_share;

    // Subtract fixed events (neutral start) from this sector's budget
    if (sectorConfig.events) {
      for (const evt of sectorConfig.events) {
        if (evt.name.toLowerCase().includes("neutral")) {
          sectorBudgetMin -= evt.duration_min;
        }
      }
    }

    // Max features that fit:
    // N features need: N * minEffort + (N-1) * minGap  (last obstacle has no trailing gap)
    // Solving: N = floor((sectorBudget + minGap) / (minEffort + minGap))
    const slotSize = minEffortMin + minGapMin;
    const maxFeatures = Math.max(1, Math.floor((sectorBudgetMin + minGapMin) / slotSize));

    if (sectorItems.length <= maxFeatures) {
      // All features fit — keep them all in their current order
      selected.push(...sectorItems);
    } else {
      // Too many features — partition into must-keep and droppable
      const mustKeep = sectorItems.filter((e) => e.item.obstacle.always_include === true);
      const droppable = sectorItems.filter((e) => e.item.obstacle.always_include !== true);

      // Budget remaining slots after reserving must-keeps
      const remainingBudget = Math.max(0, maxFeatures - mustKeep.length);

      // Score droppable by priority, keep top N
      const scored = droppable.map((entry) => ({
        ...entry,
        priority: entry.item.obstacle.if_range[1] * (TYPE_WEIGHT[entry.item.type] ?? 1.0),
      }));
      scored.sort((a, b) => b.priority - a.priority);
      const keptDroppable = scored.slice(0, remainingBudget);

      // Merge must-keep + kept droppable, restore original order by globalIndex
      const kept = [...mustKeep, ...keptDroppable];
      kept.sort((a, b) => a.globalIndex - b.globalIndex);

      selected.push(...kept);
    }
  }

  // Restore global order (sectors are already in order, but let's be safe)
  selected.sort((a, b) => a.globalIndex - b.globalIndex);

  return selected.map((entry) => entry.item);
}

// ─── Step 2: Build base sequence ───────────────────────────────────────────

function buildBaseSequence(
  config: RaceConfig,
  flatItems: FlatObstacle[],
  rng?: SeededRng,
): SequenceItem[] {
  const sequence: SequenceItem[] = [];

  // Check for neutral start event in sector 1
  const sector1 = config.sectors[0];
  const neutralStart = sector1?.events?.find(
    (e) => e.name.toLowerCase().includes("neutral"),
  );

  if (neutralStart) {
    // Fixed neutral start
    sequence.push({
      type: "event",
      name: neutralStart.name,
      base_dur: neutralStart.duration_min,
      is_fixed: true,
    });
  }

  // Calculate approach gap (time from race start to first obstacle)
  // We compute this from sector 1's duration minus the neutral start
  // minus the total obstacle time in sector 1
  if (flatItems.length > 0) {
    // Sum of all time before the first obstacle:
    // The reference uses km markers. We'll compute the approach gap
    // as: sector_1_duration - neutral_start - (sector_1_obstacles_duration + sector_1_gaps)
    // But a simpler approach: the total race duration minus all obstacle durations
    // minus all inter-obstacle gaps gives us the approach + final gap.
    // Let's use the reference approach: approach gap = total base duration
    // minus fixed events minus obstacles minus inter-obstacle gaps.

    // Compute total obstacle duration (random sample from ranges, or midpoint if no rng)
    let totalObstacleDur = 0;
    let totalGapDur = 0;
    for (const item of flatItems) {
      const [lo, hi] = item.obstacle.duration_range_min;
      const dur = rng
        ? lo + rng.next() * (hi - lo)
        : (lo + hi) / 2;
      totalObstacleDur += dur;
      totalGapDur += item.obstacle.gap_to_next_min;
    }

    const fixedTime = neutralStart ? neutralStart.duration_min : 0;
    const approachGap =
      config.total_duration_min - fixedTime - totalObstacleDur - totalGapDur;

    sequence.push({
      type: "gap",
      name: "Approach Gap",
      base_dur: Math.max(0, approachGap),
      is_fixed: false,
    });
  }

  // Add obstacles and their gaps
  for (const item of flatItems) {
    const [lo, hi] = item.obstacle.duration_range_min;
    const baseDur = rng
      ? lo + rng.next() * (hi - lo)
      : (lo + hi) / 2;

    sequence.push({
      type: item.type,
      name: item.obstacle.name,
      base_dur: baseDur,
      base_range: item.obstacle.duration_range_min,
      is_fixed: false,
      sector_id: item.sector_id,
      obstacle: item.obstacle,
    });

    // Recovery gap after this obstacle
    sequence.push({
      type: "gap",
      name: `Gap after ${item.obstacle.name}`,
      base_dur: item.obstacle.gap_to_next_min,
      is_fixed: false,
    });
  }

  return sequence;
}

// ─── Step 3: Apply scaling ─────────────────────────────────────────────────

function applyScaling(
  sequence: SequenceItem[],
  totalRaceDurationMin: number,
  targetDurationMin: number,
  minEffortMin: number,
  minGapMin?: number,
): void {
  const gScale = targetDurationMin / totalRaceDurationMin;

  // Scale fixed events (they keep their base duration)
  // Scale efforts (climbs/cobbles/gravel) with clamp
  let fixedTime = 0;
  let effortsScaledTime = 0;

  for (const item of sequence) {
    if (item.is_fixed) {
      item.scaled_dur = item.base_dur;
      fixedTime += item.base_dur;
    } else if (item.type === "climb" || item.type === "cobble" || item.type === "gravel") {
      const scaledDur = Math.max(item.base_dur * gScale, minEffortMin);
      item.scaled_dur = scaledDur;

      if (item.base_range) {
        item.scaled_range = [
          Math.max(item.base_range[0] * gScale, minEffortMin),
          Math.max(item.base_range[1] * gScale, minEffortMin),
        ];
      }

      effortsScaledTime += scaledDur;
    }
  }

  // Scale inter-obstacle gaps by gScale, floored at minGapMin.
  // The approach gap (first gap) absorbs remaining time as slack.
  const gapFloor = minGapMin ?? 0;
  let interGapsScaledTime = 0;
  let approachGapItem: SequenceItem | undefined;

  for (const item of sequence) {
    if (item.type !== "gap") continue;

    if (item.name === "Approach Gap") {
      // Approach gap is the slack variable — computed after all others
      approachGapItem = item;
      continue;
    }

    // Inter-obstacle gaps: scale by gScale, floor at minGapMin
    const scaledGap = Math.max(item.base_dur * gScale, gapFloor);
    item.scaled_dur = scaledGap;
    interGapsScaledTime += scaledGap;
  }

  // Approach gap absorbs whatever time remains
  if (approachGapItem) {
    const remaining = targetDurationMin - fixedTime - effortsScaledTime - interGapsScaledTime;
    approachGapItem.scaled_dur = Math.max(0, remaining);
  }
}

// ─── Step 4: Compile timeline ──────────────────────────────────────────────

function compileTimeline(sequence: SequenceItem[]): ScaledTimelineItem[] {
  const timeline: ScaledTimelineItem[] = [];
  let currentTime = 0;

  for (const item of sequence) {
    const dur = item.scaled_dur ?? 0;
    const startTime = currentTime;
    const endTime = currentTime + dur;

    const entry: ScaledTimelineItem = {
      type: item.type,
      name: item.name,
      start_time_min: round2(startTime),
      end_time_min: round2(endTime),
      duration_min: round2(dur),
    };

    if (item.type === "climb" || item.type === "cobble" || item.type === "gravel") {
      entry.sector_id = item.sector_id;
      if (item.scaled_range) {
        entry.duration_range_scaled_min = [
          round2(item.scaled_range[0]),
          round2(item.scaled_range[1]),
        ];
      }
      entry.obstacle = item.obstacle;
    }

    timeline.push(entry);
    currentTime = endTime;
  }

  return timeline;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
