/**
 * Step 1: Terrain Selector
 *
 * Selects terrain events per sector based on density categories.
 * Source: Spec Section 9, Step 1 — Select Terrain Events
 */
import type {
  BlueprintSector,
  ClimbDefinition,
  CourseEvent,
  TerrainLibrary,
} from "../types/index.js";
import { SeededRng } from "./rng.js";

/**
 * Calculate how many climbs to place in a sector based on density.
 *
 * Uses the sector's dip_count from its MPA pattern: each "dip" corresponds
 * to one terrain event. When terrain_rules with a count_range are provided,
 * we use those bounds; otherwise dip_count provides both min and max.
 *
 * Source: Spec Section 9, Step 1 — Density-Based Climb Count
 */
export function calculateClimbCount(
  countRange: [number, number],
  sectorDurationMin: number,
  referenceDuration: number = 20,
): number {
  const [minCount, maxCount] = countRange;
  const avgCount = (minCount + maxCount) / 2;
  const density = avgCount / referenceDuration;
  const rawCount = density * sectorDurationMin;
  const count = Math.round(rawCount);
  return Math.max(minCount, Math.min(maxCount, count));
}

/**
 * Select terrain events for a single sector.
 *
 * If terrain_rules.climb_selection exists, uses its constraints.
 * Otherwise, derives selection from mpa_pattern.dip_count and the
 * full terrain library.
 */
export function selectTerrainEvents(
  terrainLibrary: TerrainLibrary,
  sector: BlueprintSector,
  sectorDurationS: number,
  rng: SeededRng,
): CourseEvent[] {
  const climbs = terrainLibrary.climbs;
  if (climbs.length === 0) return [];

  const sectorDurationMin = sectorDurationS / 60;
  const rules = sector.terrain_rules?.climb_selection;

  let countRange: [number, number];
  let availableClimbs: ClimbDefinition[];

  if (rules) {
    countRange = rules.count_range;
    availableClimbs = rules.select_from_ids.length > 0
      ? climbs.filter((c) => rules.select_from_ids.includes(c.id))
      : climbs;
  } else {
    // Derive from dip_count: allow ± 1 around dip_count
    const dc = sector.mpa_pattern.dip_count;
    countRange = [Math.max(1, dc - 1), dc + 1];
    availableClimbs = climbs;
  }

  const climbCount = calculateClimbCount(countRange, sectorDurationMin);
  const method = rules?.selection_method ?? "random";
  const selected = selectClimbs(availableClimbs, climbCount, method, rng);

  return selected.map((climb, index) =>
    climbToCourseEvent(climb, sector.id, index),
  );
}

function selectClimbs(
  available: ClimbDefinition[],
  count: number,
  method: "random" | "sequential" | "gradient-progression",
  rng: SeededRng,
): ClimbDefinition[] {
  const n = Math.min(count, available.length);
  if (n === 0) return [];

  switch (method) {
    case "sequential":
      // Take first N climbs in the order defined in select_from_ids
      return available.slice(0, n);

    case "gradient-progression":
      // Sort by average gradient (ascending), then take first N
      return [...available]
        .sort((a, b) => {
          const avgA = (a.gradient_range_percent[0] + a.gradient_range_percent[1]) / 2;
          const avgB = (b.gradient_range_percent[0] + b.gradient_range_percent[1]) / 2;
          return avgA - avgB;
        })
        .slice(0, n);

    case "random":
    default:
      return rng.shuffle(available).slice(0, n);
  }
}

function climbToCourseEvent(
  climb: ClimbDefinition,
  sectorId: number,
  index: number,
): CourseEvent {
  const avgGradient =
    (climb.gradient_range_percent[0] + climb.gradient_range_percent[1]) / 2;

  return {
    event_id: `climb_${sectorId}_${climb.id}`,
    event_type: "climb",
    terrain_event_id: climb.id,
    gradient_pct: avgGradient,
    duration_range_s: climb.duration_range_seconds,
    character: climb.character,
    surface: climb.surface,

    // Placeholders — set by later steps
    position_in_sector: index,
    position_hint_fraction: 0,
    intensity_range: [0, 0],
    min_recovery_s: 0,
    target_mpa_recovery_pct: null,
  };
}
