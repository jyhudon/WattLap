/**
 * Raw Blueprint → RaceConfig Converter
 *
 * Normalizes a permissive RawRaceBlueprint JSON into the strict internal
 * RaceConfig type used by the Architect pipeline.
 *
 * Supports two input formats:
 *   Legacy:  Separate climbs/cobbles/gravel_sections arrays per sector
 *   v1.1:    Flat `features` array with `feature_type` routing
 *
 * Handles:
 * - winner_time_min / total_race_time_est_h → total_duration_min
 * - race_proportion / relative_duration_fraction → duration_share (with auto-normalization)
 * - baseline_IF → if_avg
 * - typical_IF + peak_IF → if_range (lower = typical_IF × 0.95, upper = peak_IF or typical_IF × 1.05)
 * - typical_xssr → xssr_range (±10%)
 * - gap_to_next_min as [min, max] array → midpoint scalar
 * - count: N → N individual ObstacleDefinition objects
 * - Surface normalization (paved→tarmac, paved_cobbled→cobbles, etc.)
 * - intensity_model → if_profile format conversion
 * - difficulty_levels (v1.1) → focus_durations L1/L2/L3
 * - features[] flat array → dispatch to climbs/cobbles/gravel/events by feature_type
 * - Focus duration auto-derivation when absent
 */
import type {
  RaceConfig,
  RaceConfigSector,
  ObstacleDefinition,
  NeutralStartEvent,
  ClimbCharacter,
} from "../types/index.js";
import type {
  RawRaceBlueprint,
  RawObstacle,
  RawSector,
  RawEvent,
  RawFeature,
  RawDifficultyLevels,
} from "./raw-blueprint-schema.js";

// ─── Feature Type Routing ───────────────────────────────────────────────────
// Maps v1.1 feature_type → internal obstacle category or special handling

type FeatureRoute = "climb" | "cobble" | "gravel" | "event" | "skip";

const FEATURE_TYPE_ROUTES: Record<string, FeatureRoute> = {
  // → events[]
  neutral_start: "event",

  // → climbs[]
  climb: "climb",
  short_climb: "climb",
  wall: "climb",
  gravel_climb: "climb",
  finishing_straight: "climb",
  circuit_lap: "climb",

  // → cobbles[]
  cobble_sector: "cobble",
  paved_cobbles: "cobble",
  medieval_cobble: "cobble",
  technical_corner: "cobble",
  crosswind_sector: "cobble",

  // → gravel[]
  gravel_sector: "gravel",
  gravel: "gravel",

  // → climbs[] (paved non-cobble)
  paved_hill: "climb",

  // → skipped (natural recovery gaps)
  descent: "skip",
  valley_feed: "skip",
};

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Convert a raw race blueprint JSON into a strict RaceConfig.
 *
 * @param raw - Permissive raw blueprint (validated beforehand)
 * @returns Strict RaceConfig ready for the Architect pipeline
 */
export function convertRawToRaceConfig(raw: RawRaceBlueprint): RaceConfig {
  // 1. Total duration — resolve from whichever field is present
  const totalDurationMin = raw.total_duration_min
    ?? raw.winner_time_min
    ?? (raw.total_race_time_est_h! * 60);

  // 2. Normalize duration fractions to sum to 1.0
  const rawFractions = raw.sectors.map(
    (s) => s.duration_share ?? s.relative_duration_fraction ?? s.race_proportion ?? 0,
  );
  const fractionSum = rawFractions.reduce((a, b) => a + b, 0);
  const normalizedFractions = fractionSum > 0
    ? rawFractions.map((f) => f / fractionSum)
    : rawFractions.map(() => 1 / raw.sectors.length);

  // 3. Convert each sector
  const sectors: RaceConfigSector[] = raw.sectors.map((rawSector, idx) => {
    const durationShare = normalizedFractions[idx]!;
    const durationMin = totalDurationMin * durationShare;

    // Determine format: v1.1 (flat features) or legacy (separate arrays)
    const hasFeatures = rawSector.features != null && rawSector.features.length > 0;

    let climbs: ObstacleDefinition[];
    let cobbles: ObstacleDefinition[];
    let gravel: ObstacleDefinition[];
    let events: NeutralStartEvent[];

    if (hasFeatures) {
      // v1.1 format: route features by feature_type
      const routed = routeFeatures(rawSector.features!);
      climbs = routed.climbs;
      cobbles = routed.cobbles;
      gravel = routed.gravel;
      events = routed.events;

      // Merge with any explicit events on the sector
      if (rawSector.events && rawSector.events.length > 0) {
        events = [...events, ...convertEvents(rawSector.events)];
      }
    } else {
      // Legacy format: read from separate arrays
      // Assign feature_order sequentially across types
      climbs = expandObstacles(rawSector.climbs ?? [], "climb");
      cobbles = expandObstacles(rawSector.cobbles ?? [], "cobble");
      gravel = expandObstacles(rawSector.gravel_sections ?? [], "gravel");
      events = convertEvents(rawSector.events ?? []);
      let legacyOrder = 0;
      for (const obs of [...climbs, ...cobbles, ...gravel]) {
        obs.feature_order = legacyOrder++;
      }
    }

    // Compute if_avg and xssr_est from obstacles if not provided
    const allObstacles = [...climbs, ...cobbles, ...gravel];
    const ifAvg = rawSector.if_avg ?? rawSector.baseline_IF ?? computeWeightedIfAvg(allObstacles);
    const xssrEst = rawSector.xssr_est ?? computeWeightedXssrEst(allObstacles);

    const sector: RaceConfigSector = {
      id: rawSector.id,
      name: rawSector.name,
      duration_min: round2(durationMin),
      duration_share: round4(durationShare),
      if_avg: round3(ifAvg),
      xssr_est: Math.round(xssrEst),
      climbs,
      cobbles,
    };

    // Only add gravel array if non-empty
    if (gravel.length > 0) {
      sector.gravel = gravel;
    }

    // Only add events if present
    if (events.length > 0) {
      sector.events = events;
    }

    return sector;
  });

  // 4. Focus durations — resolve from difficulty_levels (v1.1), focus_durations (legacy), or auto-derive
  const focusDurations = raw.focus_durations
    ?? (raw.difficulty_levels ? convertDifficultyLevels(raw.difficulty_levels) : null)
    ?? deriveFocusDurations(sectors);

  return {
    race_name: raw.race_name,
    edition: raw.edition,
    total_duration_min: round2(totalDurationMin),
    sectors,
    focus_durations: focusDurations,
  };
}

// ─── v1.1 Feature Routing ───────────────────────────────────────────────────

interface RoutedFeatures {
  climbs: ObstacleDefinition[];
  cobbles: ObstacleDefinition[];
  gravel: ObstacleDefinition[];
  events: NeutralStartEvent[];
}

/**
 * Route a v1.1 flat features array into typed obstacle/event arrays.
 */
function routeFeatures(features: RawFeature[]): RoutedFeatures {
  const climbs: ObstacleDefinition[] = [];
  const cobbles: ObstacleDefinition[] = [];
  const gravel: ObstacleDefinition[] = [];
  const events: NeutralStartEvent[] = [];

  let obstacleIndex = 0;
  for (const feat of features) {
    const route = FEATURE_TYPE_ROUTES[feat.feature_type] ?? "climb";

    if (route === "skip") continue;

    if (route === "event") {
      events.push(convertFeatureToEvent(feat));
      continue;
    }

    const obstacle = convertFeatureToObstacle(feat, route);
    obstacle.feature_order = obstacleIndex++;

    switch (route) {
      case "climb":
        climbs.push(obstacle);
        break;
      case "cobble":
        cobbles.push(obstacle);
        break;
      case "gravel":
        gravel.push(obstacle);
        break;
    }
  }

  return { climbs, cobbles, gravel, events };
}

/**
 * Convert a v1.1 feature into an ObstacleDefinition.
 */
function convertFeatureToObstacle(
  feat: RawFeature,
  type: "climb" | "cobble" | "gravel",
): ObstacleDefinition {
  // Normalize IF range: use peak_IF for upper bound if available
  const ifRange: [number, number] = feat.if_range ?? (
    feat.typical_IF != null
      ? [
          round3(feat.typical_IF * 0.95),
          round3(feat.peak_IF ?? feat.typical_IF * 1.05),
        ]
      : [0.8, 1.0]
  );

  // Normalize XSSR range
  const xssrRange: [number, number] = feat.xssr_range ?? (
    feat.typical_xssr != null
      ? [Math.round(feat.typical_xssr * 0.9), Math.round(feat.typical_xssr * 1.1)]
      : [80, 100]
  );

  // Normalize gap — handle [min, max] array or scalar, default 5 min
  const gapToNext = normalizeGap(feat.gap_to_next_min) ?? 5;

  // Normalize surface
  const surface = normalizeSurface(feat.surface);

  // Infer character from feature_type
  const character = normalizeCharacter(feat.character) ?? inferCharacterFromFeatureType(feat.feature_type);

  const obstacle: ObstacleDefinition = {
    name: feat.name,
    type,
    duration_range_min: feat.duration_range_min,
    if_range: ifRange,
    xssr_range: xssrRange,
    gap_to_next_min: round2(gapToNext),
    character,
    surface,
  };

  if (feat.always_include != null) {
    obstacle.always_include = feat.always_include;
  }

  return obstacle;
}

/**
 * Convert a v1.1 neutral_start feature into a NeutralStartEvent.
 */
function convertFeatureToEvent(feat: RawFeature): NeutralStartEvent {
  let ifProfile: NeutralStartEvent["if_profile"];

  if (feat.intensity_model) {
    const model = feat.intensity_model;
    const type = model.type === "IF_ramp" ? "ramp" as const : "steady" as const;
    ifProfile = {
      type,
      if_start: model.start_IF ?? model.IF ?? 0.6,
      if_end: model.end_IF ?? model.IF ?? 0.8,
    };
  } else {
    // Default neutral start ramp
    ifProfile = { type: "ramp", if_start: 0.6, if_end: 0.8 };
  }

  return {
    name: feat.name,
    description: feat.tactical_note,
    duration_min: feat.duration_range_min[0],
    if_profile: ifProfile,
  };
}

/**
 * Infer ClimbCharacter from v1.1 feature_type when not explicitly provided.
 */
function inferCharacterFromFeatureType(featureType: string): ClimbCharacter {
  switch (featureType) {
    case "wall":
    case "short_climb":
      return "punchy";
    case "finishing_straight":
      return "explosive";
    case "climb":
    case "gravel_climb":
    case "paved_hill":
      return "sustained";
    case "crosswind_sector":
    case "circuit_lap":
      return "grinder";
    default:
      return "mixed";
  }
}

// ─── v1.1 Difficulty Levels Conversion ──────────────────────────────────────

/**
 * Convert v1.1 difficulty_levels block to internal L1/L2/L3 focus_durations format.
 *
 * Mapping: endurance → L1, race_prep → L2, full_gas → L3
 */
function convertDifficultyLevels(
  dl: RawDifficultyLevels,
): { L1: Record<string, number>; L2: Record<string, number>; L3: Record<string, number> } {
  const profileMap: Array<[keyof typeof dl.profiles, string]> = [
    ["endurance", "L1"],
    ["race_prep", "L2"],
    ["full_gas", "L3"],
  ];

  const result: Record<string, Record<string, number>> = {};

  for (const [profileName, levelKey] of profileMap) {
    const profile = dl.profiles[profileName];
    const sectorMap: Record<string, number> = {};

    if (profile && profile.sectors) {
      for (const entry of profile.sectors) {
        sectorMap[`sector_${entry.sector_id}`] = entry.focus_seconds;
      }
    }

    result[levelKey] = sectorMap;
  }

  return result as { L1: Record<string, number>; L2: Record<string, number>; L3: Record<string, number> };
}

// ─── Legacy Obstacle Expansion ──────────────────────────────────────────────

function expandObstacles(
  rawObstacles: RawObstacle[],
  type: "climb" | "cobble" | "gravel",
): ObstacleDefinition[] {
  const result: ObstacleDefinition[] = [];

  for (const raw of rawObstacles) {
    const count = raw.count ?? 1;

    // Normalize IF range — use peak_IF for upper bound if available
    const ifRange: [number, number] = raw.if_range ?? (
      raw.typical_IF != null
        ? [
            round3(raw.typical_IF * 0.95),
            round3(raw.peak_IF ?? raw.typical_IF * 1.05),
          ]
        : [0.8, 1.0]
    );

    // Normalize XSSR range
    const xssrRange: [number, number] = raw.xssr_range ?? (
      raw.typical_xssr != null
        ? [Math.round(raw.typical_xssr * 0.9), Math.round(raw.typical_xssr * 1.1)]
        : [80, 100]
    );

    // Normalize gap — handle [min, max] array, scalar, or legacy alias
    const gapToNext = normalizeGap(raw.gap_to_next_min) ?? (
      raw.approx_time_gaps_to_next_feature_min != null
        ? (raw.approx_time_gaps_to_next_feature_min[0] + raw.approx_time_gaps_to_next_feature_min[1]) / 2
        : 5
    );

    // Normalize surface
    const surface = normalizeSurface(raw.surface);

    // Normalize character
    const character = normalizeCharacter(raw.character);

    for (let i = 0; i < count; i++) {
      const name = count > 1 ? `${raw.name} #${i + 1}` : raw.name;

      const obstacle: ObstacleDefinition = {
        name,
        type,
        duration_range_min: raw.duration_range_min,
        if_range: ifRange,
        xssr_range: xssrRange,
        gap_to_next_min: round2(gapToNext),
        character,
        surface,
      };

      if (raw.always_include != null) {
        obstacle.always_include = raw.always_include;
      }

      result.push(obstacle);
    }
  }

  return result;
}

// ─── Gap Normalization ──────────────────────────────────────────────────────

/**
 * Normalize gap_to_next_min from scalar or [min, max] array to scalar midpoint.
 * Returns null if the input is null/undefined.
 */
function normalizeGap(gap: number | [number, number] | undefined | null): number | null {
  if (gap == null) return null;
  if (Array.isArray(gap)) {
    return (gap[0] + gap[1]) / 2;
  }
  return gap;
}

// ─── Event Conversion ────────────────────────────────────────────────────────

function convertEvents(rawEvents: RawEvent[]): NeutralStartEvent[] {
  return rawEvents
    .filter((e) => {
      // Only convert events that are neutral starts or similar
      const isNeutral = e.name.toLowerCase().includes("neutral");
      const hasIntensity = e.if_profile != null || e.intensity_model != null;
      return isNeutral || hasIntensity;
    })
    .map((e) => {
      // Normalize intensity model format
      let ifProfile: NeutralStartEvent["if_profile"];

      if (e.if_profile) {
        ifProfile = e.if_profile;
      } else if (e.intensity_model) {
        const model = e.intensity_model;
        const type = model.type === "IF_ramp" ? "ramp" as const : "steady" as const;
        ifProfile = {
          type,
          if_start: model.start_IF ?? model.IF ?? 0.6,
          if_end: model.end_IF ?? model.IF ?? 0.8,
        };
      } else {
        ifProfile = { type: "ramp", if_start: 0.6, if_end: 0.8 };
      }

      return {
        name: e.name,
        description: e.description,
        duration_min: e.duration_min,
        if_profile: ifProfile,
      };
    });
}

// ─── Surface Normalization ───────────────────────────────────────────────────

function normalizeSurface(raw?: string): "cobbles" | "tarmac" | "mixed" | "gravel" {
  if (!raw) return "tarmac";

  const lower = raw.toLowerCase().replace(/[_-]/g, "");
  if (lower === "paved" || lower === "tarmac" || lower === "asphalt" || lower === "concrete") return "tarmac";
  if (lower === "cobbles" || lower === "pavedcobbled" || lower === "cobblestone"
      || lower === "cobble" || lower === "medievalcobble" || lower === "pavedcobbles"
      || lower.includes("medieval") || lower.includes("cobblestone")) return "cobbles";
  if (lower === "gravel" || lower === "dirt" || lower === "sterrato") return "gravel";
  if (lower.includes("mixed") || lower.includes("gravel")) return "mixed";
  return "tarmac";
}

// ─── Character Normalization ─────────────────────────────────────────────────

function normalizeCharacter(raw?: string): ClimbCharacter {
  if (!raw) return "mixed";
  const lower = raw.toLowerCase();
  if (lower === "punchy") return "punchy";
  if (lower === "grinder") return "grinder";
  if (lower === "explosive") return "explosive";
  if (lower === "sustained") return "sustained";
  return "mixed";
}

// ─── IF/XSSr Aggregation ─────────────────────────────────────────────────────

function computeWeightedIfAvg(obstacles: ObstacleDefinition[]): number {
  if (obstacles.length === 0) return 0.8;

  let totalWeight = 0;
  let weightedSum = 0;
  for (const obs of obstacles) {
    const midDur = (obs.duration_range_min[0] + obs.duration_range_min[1]) / 2;
    const midIf = (obs.if_range[0] + obs.if_range[1]) / 2;
    weightedSum += midIf * midDur;
    totalWeight += midDur;
  }

  return totalWeight > 0 ? weightedSum / totalWeight : 0.8;
}

function computeWeightedXssrEst(obstacles: ObstacleDefinition[]): number {
  if (obstacles.length === 0) return 80;

  let totalWeight = 0;
  let weightedSum = 0;
  for (const obs of obstacles) {
    const midDur = (obs.duration_range_min[0] + obs.duration_range_min[1]) / 2;
    const midXssr = (obs.xssr_range[0] + obs.xssr_range[1]) / 2;
    weightedSum += midXssr * midDur;
    totalWeight += midDur;
  }

  return totalWeight > 0 ? weightedSum / totalWeight : 80;
}

// ─── Focus Duration Derivation ───────────────────────────────────────────────

/**
 * Auto-derive focus durations for each sector at each difficulty level.
 *
 * Uses an IF-based exponential interpolation with position modifier:
 *   - Higher IF → shorter focus (more anaerobic)
 *   - Later sectors → shorter focus (progressive fatigue)
 *   - L1 = L2 × 1.5, L3 = L2 × 0.5
 *
 * The mapping:
 *   IF 0.75 → ~1200s focus (endurance)
 *   IF 1.00 → ~600s focus (threshold)
 *   IF 1.25 → ~120s focus (VO2max/sprint)
 *
 * Formula: focus_L2 = 1200 × e^(-3.46 × (IF - 0.75))
 *          where 3.46 = ln(1200/120) / 0.50
 *
 * Position modifier: focus *= (1 - 0.15 × normalizedPosition)
 *   i.e., last sector gets 15% shorter focus than first
 */
export function deriveFocusDurations(
  sectors: RaceConfigSector[],
): { L1: Record<string, number>; L2: Record<string, number>; L3: Record<string, number> } {
  const L1: Record<string, number> = {};
  const L2: Record<string, number> = {};
  const L3: Record<string, number> = {};

  const k = Math.log(1200 / 120) / 0.50; // ≈ 4.605

  for (let i = 0; i < sectors.length; i++) {
    const sector = sectors[i]!;
    const key = `sector_${sector.id}`;

    // Normalized position: 0 for first sector, 1 for last
    const normalizedPos = sectors.length > 1 ? i / (sectors.length - 1) : 0;

    // IF average for this sector
    const ifAvg = sector.if_avg;

    // Base focus from IF (exponential interpolation)
    const baseFocus = 1200 * Math.exp(-k * (ifAvg - 0.75));

    // Position modifier: later sectors get shorter focus
    const positionModifier = 1 - 0.15 * normalizedPos;

    // L2 base
    const focusL2 = Math.round(Math.max(30, Math.min(1800, baseFocus * positionModifier)));

    // L1 is longer (more endurance-like), L3 is shorter (more anaerobic)
    const focusL1 = Math.round(focusL2 * 1.5);
    const focusL3 = Math.round(focusL2 * 0.5);

    L1[key] = Math.min(1800, focusL1);
    L2[key] = focusL2;
    L3[key] = Math.max(30, focusL3);
  }

  return { L1, L2, L3 };
}

// ─── Utilities ───────────────────────────────────────────────────────────────

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
