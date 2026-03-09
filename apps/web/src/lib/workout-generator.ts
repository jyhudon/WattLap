/**
 * Workout Generation — wires UI inputs to @wattlap/core
 *
 * Handles:
 * - Loading race configs from core (Tour of Flanders, Strade Bianche, etc.)
 * - Mapping L1/L2/L3 difficulty to full DifficultyOverlay objects
 * - Calling buildCourseSkeleton() then optimizeWorkout()
 * - Converting HIE from kJ (UI) to joules (core)
 */
import type {
  FitnessSignature,
  DifficultyOverlay,
  CourseSkeleton,
  RaceConfig,
  RaceRegistryEntry,
  LoadBlueprintResult,
} from "@wattlap/core";
import {
  buildCourseSkeleton,
  optimizeWorkout,
  getRaceConfig,
  listRaces,
  loadAndRegisterBlueprint,
} from "@wattlap/core";
import type { OptimizeWorkoutResult } from "@wattlap/core";

// ─── Difficulty Overlay Configurations ──────────────────────────────────────
// Per spec: DS targets are DS score values (τ = duration/8)
//   L1 = 65-90,  L2 = 90-110,  L3 = 110-130
// MPA floor f_factor: safety exit clause (higher = more conservative)
//   L1 ≈ 0.5,  L2 ≈ 0.4,  L3 ≈ 0.3
// Focus durations now live in the race config, not the overlay.
// The overlay's focus_durations_by_sector is kept as empty fallback.
//
// max_if_allowed raised to 2.5 to accommodate race config obstacles
// that have per-instance IF ranges (e.g., Paterberg at IF 1.7–2.0).
// The overlay max is only used by the legacy RaceBlueprint pipeline;
// RaceConfig obstacles define their own IF ranges.

function getDifficultyOverlay(level: "L1" | "L2" | "L3"): DifficultyOverlay {
  const configs: Record<string, DifficultyOverlay> = {
    L1: {
      level: "L1",
      target_ds: [65, 90],
      focus_durations_by_sector: {},
      mpa_floor: { f_factor: 0.5 },
      recovery_intensity: { if_range: [0.50, 0.60] },
      climb_intensity: {
        sustained_if_range: [0.75, 0.85],
        punchy_if_range: [0.85, 0.95],
        max_if_allowed: 2.5,
      },
      recovery_settings: {
        min_recovery_time_s: 120,
        min_mpa_recovery_pct: 80,
      },
    },
    L2: {
      level: "L2",
      target_ds: [90, 110],
      focus_durations_by_sector: {},
      mpa_floor: { f_factor: 0.4 },
      recovery_intensity: { if_range: [0.60, 0.70] },
      climb_intensity: {
        sustained_if_range: [0.85, 0.95],
        punchy_if_range: [0.95, 1.05],
        max_if_allowed: 2.5,
      },
      recovery_settings: {
        min_recovery_time_s: 90,
        min_mpa_recovery_pct: 75,
      },
    },
    L3: {
      level: "L3",
      target_ds: [110, 130],
      focus_durations_by_sector: {},
      mpa_floor: { f_factor: 0.3 },
      recovery_intensity: { if_range: [0.70, 0.80] },
      climb_intensity: {
        sustained_if_range: [0.95, 1.10],
        punchy_if_range: [1.05, 1.20],
        max_if_allowed: 2.5,
      },
      recovery_settings: {
        min_recovery_time_s: 60,
        min_mpa_recovery_pct: 65,
      },
    },
  };

  return configs[level]!;
}

// ─── Available Races (backed by @wattlap/core registry) ─────────────────────

export interface AvailableRace {
  id: string;
  name: string;
  raceType: string;
  durationRange: [number, number]; // min, max in minutes
}

/**
 * Get the list of available races from the core registry.
 * Returns a fresh snapshot each call so newly loaded races appear immediately.
 */
export function getAvailableRaces(): AvailableRace[] {
  return listRaces().map((entry: RaceRegistryEntry) => ({
    id: entry.id,
    name: entry.name,
    raceType: entry.raceType,
    durationRange: entry.durationRange,
  }));
}

/** @deprecated Use getAvailableRaces() — kept for backwards compat during migration */
export const AVAILABLE_RACES: AvailableRace[] = getAvailableRaces();

/**
 * Load a raw JSON blueprint into the registry.
 * Returns the race id on success, or throws with validation errors.
 */
export function loadRaceFromJSON(json: unknown): string {
  const result: LoadBlueprintResult = loadAndRegisterBlueprint(json);
  if (!result.ok) {
    throw new Error(`Blueprint validation failed:\n${result.errors.join("\n")}`);
  }
  return result.id;
}

// ─── Generate Workout ───────────────────────────────────────────────────────

export interface GenerateWorkoutInput {
  name: string;
  PP: number;   // watts
  HIE: number;  // kJ (will convert to joules)
  CP: number;   // watts
  raceId: string;
  difficulty: "L1" | "L2" | "L3";
  durationMin: number;
}

export interface GenerateWorkoutOutput {
  result: OptimizeWorkoutResult;
  athlete: FitnessSignature;
  skeleton: CourseSkeleton;
}

/**
 * Generate a workout from UI inputs.
 * Runs synchronously (should be called from a setTimeout or Web Worker).
 */
export function generateWorkout(input: GenerateWorkoutInput): GenerateWorkoutOutput {
  // Convert HIE from kJ to joules
  const athlete: FitnessSignature = {
    PP: input.PP,
    HIE: input.HIE * 1000,
    CP: input.CP,
  };

  // Get race config from core registry
  const raceConfig = getRaceConfig(input.raceId);
  if (!raceConfig) {
    const available = getAvailableRaces().map((r) => r.id).join(", ");
    throw new Error(`Unknown race: ${input.raceId}. Available: ${available}`);
  }

  // Get difficulty overlay
  const difficulty = getDifficultyOverlay(input.difficulty);

  // Stage 1: Build course skeleton (auto-detects RaceConfig vs RaceBlueprint)
  const skeleton = buildCourseSkeleton(
    raceConfig,
    difficulty,
    input.durationMin,
    athlete,
    { seed: Date.now() },
  );

  // Stage 2: Optimize workout
  const result = optimizeWorkout(skeleton, {
    seed: Date.now(),
  });

  return { result, athlete, skeleton };
}
