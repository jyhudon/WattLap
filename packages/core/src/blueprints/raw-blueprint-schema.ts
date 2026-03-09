/**
 * Raw Race Blueprint Schema
 *
 * Permissive TypeScript interface for human-authored JSON race blueprints.
 * Accepts multiple conventions:
 *   - Legacy format (Tour of Flanders v1, Strade Bianche v1): separate climbs/cobbles/gravel arrays
 *   - Skill v1.1 format: flat `features` array with `feature_type` routing
 *
 * Normalizes them via the converter in convert-blueprint.ts.
 *
 * Design principle: accept generously, normalize strictly.
 */

// ─── Raw Blueprint Types ─────────────────────────────────────────────────────

/** Top-level raw race blueprint — what a human writes as JSON */
export interface RawRaceBlueprint {
  race_name: string;
  edition?: number;
  notes?: string;

  /** Schema version — v1.1 blueprints set this to "1.1" */
  schema_version?: string;

  /** Total race duration — provide ONE of these three */
  total_duration_min?: number;
  total_race_time_est_h?: number;
  /** v1.1 canonical name: winning time in minutes */
  winner_time_min?: number;

  /** v1.1 race metadata (passthrough — preserved but not used in simulation) */
  category?: string;
  total_distance_km?: number;
  total_elevation_gain_m?: number;
  start_city?: string;
  finish_city?: string;
  race_type?: string;
  primary_feature_type?: string;
  surface_character?: string;

  /** Sector definitions */
  sectors: RawSector[];

  /** Legacy focus durations: L1/L2/L3 keyed by sector.
   *  If absent, the converter will auto-derive them. */
  focus_durations?: {
    L1: Record<string, number>;
    L2: Record<string, number>;
    L3: Record<string, number>;
  };

  /** v1.1 difficulty levels block — alternative to focus_durations.
   *  Maps endurance→L1, race_prep→L2, full_gas→L3. */
  difficulty_levels?: RawDifficultyLevels;
}

/** v1.1 difficulty_levels block (Section 7a) */
export interface RawDifficultyLevels {
  description?: string;
  profiles: {
    endurance?: RawDifficultyProfile;
    race_prep?: RawDifficultyProfile;
    full_gas?: RawDifficultyProfile;
  };
}

export interface RawDifficultyProfile {
  label?: string;
  rider_archetype?: string;
  sectors: Array<{
    sector_id: number;
    focus_seconds: number;
    focus_label?: string;
  }>;
}

/** A sector in the raw blueprint */
export interface RawSector {
  id: number;
  name: string;
  description?: string;

  /** Duration fraction — provide ONE of these three */
  duration_share?: number;
  relative_duration_fraction?: number;
  /** v1.1 canonical name */
  race_proportion?: number;

  /** Optional sector-level IF and XSSr (if not present, derived from obstacles) */
  if_avg?: number;
  xssr_est?: number;
  /** v1.1 canonical name for sector baseline IF */
  baseline_IF?: number;

  /** v1.1 sector metadata (passthrough — preserved but not used in simulation) */
  km_start?: number;
  km_end?: number;
  duration_min?: number;
  character?: string;
  ds_message?: string;

  /** Legacy obstacle arrays — all optional */
  climbs?: RawObstacle[];
  cobbles?: RawObstacle[];
  gravel_sections?: RawObstacle[];

  /** v1.1 flat features array — alternative to separate obstacle arrays.
   *  Each feature has a feature_type that routes it to the correct obstacle type. */
  features?: RawFeature[];

  /** Events (neutral starts, etc.) */
  events?: RawEvent[];

  /** Surface metadata (informational, not used for conversion) */
  surfaces?: {
    primary?: string;
    cobbles_count?: number;
  };

  /** Summary counts (informational, not used for conversion) */
  summary_counts?: {
    features_count?: number;
    gravel_sections_count?: number;
    cobble_sections_count?: number;
    climb_count?: number;
    technical_corner_count?: number;
    crosswind_count?: number;
    /** Legacy alias */
    climbs_count?: number;
  };
}

/** v1.1 flat feature definition — routes to obstacle type via feature_type */
export interface RawFeature {
  /** Feature ID: "S{sector}_F{n}" */
  id?: string;
  name: string;
  /** Primary type from v1.1 controlled vocabulary — determines routing */
  feature_type: string;
  surface?: string;

  /** Race geometry (passthrough — not used in simulation) */
  length_km?: number;
  km_in_race?: number;
  elevation_gain_m?: number;
  gradient_avg_pct?: number;
  gradient_max_pct?: number;

  /** Duration range in minutes [lo, hi] */
  duration_range_min: [number, number];

  /** Intensity — provide typical_IF (v1.1) or if_range (legacy) */
  typical_IF?: number;
  peak_IF?: number;
  if_range?: [number, number];

  /** XSS rate — provide typical_xssr (v1.1) or xssr_range (legacy) */
  typical_xssr?: number;
  xssr_range?: [number, number];

  /** Peak surge durations in seconds [min_s, max_s] (passthrough) */
  peak_surge_duration_s?: [number, number];

  /** Gap to next feature — scalar or [min, max] array */
  gap_to_next_min?: number | [number, number];

  /** v1.1 feature metadata */
  intensity_modifiers?: string[];
  sector_proportion?: number;
  continuous_with_next?: boolean;
  tactical_note?: string;
  historical_significance?: string;
  feature_subtype?: string;
  surface_note?: string;
  star_rating?: number;
  climb_category?: string;
  character?: string;

  /** Intensity model for neutral_start features */
  intensity_model?: {
    type: string;
    start_IF?: number;
    end_IF?: number;
    IF?: number;
  };

  /** When true, feature budgeting will never drop this feature regardless of duration. */
  always_include?: boolean;
}

/** A raw obstacle definition — accepts multiple naming conventions */
export interface RawObstacle {
  name: string;
  type?: string;
  description?: string;
  surface?: string;

  /** Number of instances to expand (default: 1) */
  count?: number;

  /** Duration range in minutes [lo, hi] */
  duration_range_min: [number, number];

  /** Intensity factor — provide ONE format */
  if_range?: [number, number];
  typical_IF?: number;
  /** v1.1 peak intensity for hardest moments */
  peak_IF?: number;

  /** XSS rate — provide ONE format */
  xssr_range?: [number, number];
  typical_xssr?: number;

  /** Gap to next feature — provide ONE format.
   *  Scalar (legacy) or [min, max] array (v1.1) — converter takes midpoint. */
  gap_to_next_min?: number | [number, number];
  approx_time_gaps_to_next_feature_min?: [number, number];

  /** Character (optional) */
  character?: string;

  /** When true, feature budgeting will never drop this obstacle regardless of duration. */
  always_include?: boolean;
}

/** A raw event definition (neutral start, etc.) */
export interface RawEvent {
  name: string;
  type?: string;
  description?: string;
  duration_min: number;

  /** Intensity model — provide ONE format */
  if_profile?: {
    type: "ramp" | "steady";
    if_start: number;
    if_end: number;
  };
  intensity_model?: {
    type: string;
    start_IF?: number;
    end_IF?: number;
    IF?: number;
  };
}

// ─── Input Normalization ─────────────────────────────────────────────────────
// Normalizes field-name variants so the converter/validator only deal with
// canonical names.  Called once at the JSON-ingestion boundary.

/**
 * Normalize a raw JSON object into the canonical RawRaceBlueprint shape.
 *
 * Handles:
 *   - Nested `race` object → lift `race.name` → `race_name`, etc.
 *   - Feature `type` → `feature_type`
 *   - Feature `IF_range` → `if_range`
 *
 * Mutates the input object in-place for efficiency and returns the typed reference.
 */
export function normalizeRawBlueprint(json: unknown): RawRaceBlueprint {
  const raw = json as Record<string, unknown>;

  // ── Lift nested "race" object to top-level fields ──
  if (raw.race && typeof raw.race === "object" && !Array.isArray(raw.race)) {
    const race = raw.race as Record<string, unknown>;
    if (raw.race_name == null && race.name != null) raw.race_name = race.name;
    if (raw.winner_time_min == null && race.winner_time_min != null) raw.winner_time_min = race.winner_time_min;
    if (raw.edition == null && race.edition != null) raw.edition = race.edition;
    if (raw.surface_character == null && race.surface_character != null) raw.surface_character = race.surface_character;
    if (raw.total_distance_km == null && race.total_distance_km != null) raw.total_distance_km = race.total_distance_km;
    if (raw.total_elevation_gain_m == null && race.total_elevation_m != null) raw.total_elevation_gain_m = race.total_elevation_m;
  }

  // ── Normalize feature fields in each sector ──
  if (Array.isArray(raw.sectors)) {
    for (const sector of raw.sectors as Array<Record<string, unknown>>) {
      if (Array.isArray(sector.features)) {
        for (const feat of sector.features as Array<Record<string, unknown>>) {
          // "type" → "feature_type"
          if (feat.type != null && feat.feature_type == null) {
            feat.feature_type = feat.type;
          }
          // "IF_range" → "if_range"
          if (feat.IF_range != null && feat.if_range == null) {
            feat.if_range = feat.IF_range;
          }
        }
      }
    }
  }

  return raw as unknown as RawRaceBlueprint;
}

// ─── Validation ──────────────────────────────────────────────────────────────

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validate a raw race blueprint for completeness and correctness.
 *
 * Supports both legacy (separate arrays) and v1.1 (flat features) formats.
 * Returns errors (must fix) and warnings (auto-corrected or informational).
 */
export function validateRawBlueprint(raw: RawRaceBlueprint): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Race name required
  if (!raw.race_name || raw.race_name.trim().length === 0) {
    errors.push("race_name is required and must be non-empty");
  }

  // 2. Duration: one of the three must be present
  if (raw.total_duration_min == null && raw.total_race_time_est_h == null && raw.winner_time_min == null) {
    errors.push("Either total_duration_min, total_race_time_est_h, or winner_time_min must be provided");
  }
  if (raw.total_duration_min != null && raw.total_duration_min <= 0) {
    errors.push("total_duration_min must be positive");
  }
  if (raw.total_race_time_est_h != null && raw.total_race_time_est_h <= 0) {
    errors.push("total_race_time_est_h must be positive");
  }
  if (raw.winner_time_min != null && raw.winner_time_min <= 0) {
    errors.push("winner_time_min must be positive");
  }

  // 3. Sectors: non-empty
  if (!raw.sectors || raw.sectors.length === 0) {
    errors.push("sectors array must be non-empty");
    return { valid: errors.length === 0, errors, warnings };
  }

  // 4. Validate difficulty_levels if present
  if (raw.difficulty_levels) {
    validateDifficultyLevels(raw.difficulty_levels, raw.sectors.length, errors, warnings);
  }

  // 5. Check each sector
  const sectorIds = new Set<number>();
  let fractionSum = 0;

  for (const sector of raw.sectors) {
    // ID uniqueness
    if (sectorIds.has(sector.id)) {
      errors.push(`Duplicate sector id: ${sector.id}`);
    }
    sectorIds.add(sector.id);

    // Name required
    if (!sector.name || sector.name.trim().length === 0) {
      errors.push(`Sector ${sector.id}: name is required`);
    }

    // Duration fraction — accept any of the three aliases
    const fraction = sector.duration_share ?? sector.relative_duration_fraction ?? sector.race_proportion;
    if (fraction == null) {
      errors.push(`Sector ${sector.id}: either duration_share, relative_duration_fraction, or race_proportion is required`);
    } else if (fraction <= 0) {
      errors.push(`Sector ${sector.id}: duration fraction must be positive`);
    } else {
      fractionSum += fraction;
    }

    // Determine if this is v1.1 (flat features) or legacy (separate arrays)
    const hasFeatures = sector.features != null && sector.features.length > 0;
    const hasLegacyObstacles = (sector.climbs?.length ?? 0) > 0
      || (sector.cobbles?.length ?? 0) > 0
      || (sector.gravel_sections?.length ?? 0) > 0;

    if (hasFeatures) {
      // v1.1 format: validate features
      for (const feat of sector.features!) {
        validateFeature(feat, sector.id, errors, warnings);
      }
    } else if (hasLegacyObstacles) {
      // Legacy format: validate obstacles
      const allObstacles = [
        ...(sector.climbs ?? []),
        ...(sector.cobbles ?? []),
        ...(sector.gravel_sections ?? []),
      ];
      for (const obs of allObstacles) {
        validateObstacle(obs, sector.id, errors, warnings);
      }
    }
    // Allow empty sectors (some sectors may be pure transitions)

    // Validate events
    for (const event of sector.events ?? []) {
      if (!event.name) {
        errors.push(`Sector ${sector.id}: event name is required`);
      }
      if (event.duration_min <= 0) {
        errors.push(`Sector ${sector.id}: event duration_min must be positive`);
      }
      if (!event.if_profile && !event.intensity_model) {
        warnings.push(`Sector ${sector.id}: event "${event.name}" has no intensity model`);
      }
    }
  }

  // 6. Duration fractions sum check
  if (fractionSum > 0) {
    if (Math.abs(fractionSum - 1.0) > 0.01) {
      warnings.push(
        `Duration fractions sum to ${fractionSum.toFixed(3)} (expected ~1.0). Will auto-normalize.`
      );
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

function validateDifficultyLevels(
  dl: RawDifficultyLevels,
  sectorCount: number,
  errors: string[],
  warnings: string[],
): void {
  const profileNames = ["endurance", "race_prep", "full_gas"] as const;

  for (const name of profileNames) {
    const profile = dl.profiles[name];
    if (!profile) {
      warnings.push(`difficulty_levels: missing "${name}" profile — will auto-derive`);
      continue;
    }

    if (!profile.sectors || profile.sectors.length === 0) {
      errors.push(`difficulty_levels.${name}: sectors array must be non-empty`);
      continue;
    }

    if (profile.sectors.length !== sectorCount) {
      warnings.push(
        `difficulty_levels.${name}: has ${profile.sectors.length} sector entries but race has ${sectorCount} sectors`
      );
    }

    // Verify focus_seconds decrease S1→S6
    for (let i = 1; i < profile.sectors.length; i++) {
      const prev = profile.sectors[i - 1]!;
      const curr = profile.sectors[i]!;
      if (curr.focus_seconds > prev.focus_seconds) {
        warnings.push(
          `difficulty_levels.${name}: focus_seconds should decrease S1→S6 but sector ${curr.sector_id} (${curr.focus_seconds}s) > sector ${prev.sector_id} (${prev.focus_seconds}s)`
        );
      }
    }
  }
}

function validateFeature(
  feat: RawFeature,
  sectorId: number,
  errors: string[],
  warnings: string[],
): void {
  const prefix = `Sector ${sectorId}, feature "${feat.name}"`;

  if (!feat.name || feat.name.trim().length === 0) {
    errors.push(`Sector ${sectorId}: feature name is required`);
  }

  if (!feat.feature_type || feat.feature_type.trim().length === 0) {
    errors.push(`${prefix}: feature_type is required`);
  }

  // Skip further validation for non-obstacle types (descent, valley_feed)
  const skipTypes = new Set(["descent", "valley_feed"]);
  if (skipTypes.has(feat.feature_type)) return;

  // Duration range
  if (!feat.duration_range_min) {
    errors.push(`${prefix}: duration_range_min is required`);
  } else {
    const [lo, hi] = feat.duration_range_min;
    if (lo > hi) {
      errors.push(`${prefix}: duration_range_min[0] (${lo}) > [1] (${hi})`);
    }
    if (lo <= 0) {
      errors.push(`${prefix}: duration_range_min values must be positive`);
    }
  }

  // IF: at least one source (relaxed for neutral_start which uses intensity_model)
  if (feat.feature_type !== "neutral_start") {
    if (feat.if_range == null && feat.typical_IF == null) {
      errors.push(`${prefix}: either if_range or typical_IF is required`);
    }
  }

  // XSSR: at least one source (relaxed for neutral_start)
  if (feat.feature_type !== "neutral_start") {
    if (feat.xssr_range == null && feat.typical_xssr == null) {
      errors.push(`${prefix}: either xssr_range or typical_xssr is required`);
    }
  }

  // wet_risk mandatory for gravel/cobble surfaces
  const wetRiskSurfaces = new Set(["gravel", "cobble", "medieval_cobble", "paved_cobbles"]);
  if (feat.surface && wetRiskSurfaces.has(feat.surface)) {
    if (!feat.intensity_modifiers || !feat.intensity_modifiers.includes("wet_risk")) {
      warnings.push(`${prefix}: wet_risk should be in intensity_modifiers for ${feat.surface} surface`);
    }
  }
}

function validateObstacle(
  obs: RawObstacle,
  sectorId: number,
  errors: string[],
  warnings: string[],
): void {
  const prefix = `Sector ${sectorId}, obstacle "${obs.name}"`;

  if (!obs.name || obs.name.trim().length === 0) {
    errors.push(`Sector ${sectorId}: obstacle name is required`);
  }

  // Duration range
  const [lo, hi] = obs.duration_range_min;
  if (lo > hi) {
    errors.push(`${prefix}: duration_range_min[0] (${lo}) > [1] (${hi})`);
  }
  if (lo <= 0) {
    errors.push(`${prefix}: duration_range_min values must be positive`);
  }

  // IF: at least one source
  if (obs.if_range == null && obs.typical_IF == null) {
    errors.push(`${prefix}: either if_range or typical_IF is required`);
  }
  if (obs.if_range) {
    if (obs.if_range[0] > obs.if_range[1]) {
      errors.push(`${prefix}: if_range[0] > if_range[1]`);
    }
  }

  // XSSR: at least one source
  if (obs.xssr_range == null && obs.typical_xssr == null) {
    errors.push(`${prefix}: either xssr_range or typical_xssr is required`);
  }

  // Gap: at least one source
  if (obs.gap_to_next_min == null && obs.approx_time_gaps_to_next_feature_min == null) {
    errors.push(`${prefix}: either gap_to_next_min or approx_time_gaps_to_next_feature_min is required`);
  }

  // Count sanity
  if (obs.count != null && obs.count < 1) {
    errors.push(`${prefix}: count must be >= 1`);
  }
  if (obs.count != null && obs.count > 20) {
    warnings.push(`${prefix}: count=${obs.count} is unusually high`);
  }
}
