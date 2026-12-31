/**
 * Dynamic Race Registry
 *
 * Runtime registry that replaces hardcoded race config maps.
 * Supports:
 *   - Built-in races (Tour of Flanders, Strade Bianche) seeded at import time
 *   - User-loaded races via JSON blueprint upload (validate → convert → register)
 *   - Listing available races for UI dropdowns
 *
 * The registry lives in @wattlap/core so both the web app and any future
 * consumer (CLI, API) share the same race catalog.
 */
import type { RaceConfig } from "../types/index.js";
import type { RawRaceBlueprint, ValidationResult } from "./raw-blueprint-schema.js";
import { validateRawBlueprint, normalizeRawBlueprint } from "./raw-blueprint-schema.js";
import { convertRawToRaceConfig } from "./convert-blueprint.js";

// ─── Built-in blueprint JSON data (source of truth for shipped races) ──────
// To update a built-in race, replace the JSON file in data/ and rebuild.
import tourOfFlandersData from "./data/tour-of-flanders.json" with { type: "json" };
import stradeBiancheData from "./data/strade-bianche.json" with { type: "json" };
import parisRoubaixData from "./data/paris-roubaix.json" with { type: "json" };
import amstelGoldRaceData from "./data/amstel-gold-race.json" with { type: "json" };

// ─── Types ──────────────────────────────────────────────────────────────────

export interface RaceRegistryEntry {
  id: string;
  name: string;
  raceType: string;
  durationRange: [number, number];
  config: RaceConfig;
  /** true for built-in races shipped with the package */
  builtIn: boolean;
}

export type LoadBlueprintResult = {
  ok: true;
  id: string;
  entry: RaceRegistryEntry;
} | {
  ok: false;
  errors: string[];
};

// ─── Registry ───────────────────────────────────────────────────────────────

const registry = new Map<string, RaceRegistryEntry>();

/** Original race files, kept for display (gradients, real km, tactical notes). */
const rawBlueprints = new Map<string, RawRaceBlueprint>();

/**
 * Register a race config with UI metadata.
 * Overwrites any existing entry with the same id.
 */
export function registerRace(
  id: string,
  config: RaceConfig,
  meta: { name: string; raceType: string; durationRange: [number, number]; builtIn?: boolean },
): RaceRegistryEntry {
  const entry: RaceRegistryEntry = {
    id,
    name: meta.name,
    raceType: meta.raceType,
    durationRange: meta.durationRange,
    config,
    builtIn: meta.builtIn ?? false,
  };
  registry.set(id, entry);
  rawBlueprints.delete(id);
  return entry;
}

/**
 * Get a race config by id. Returns undefined if not found.
 */
export function getRaceConfig(id: string): RaceConfig | undefined {
  return registry.get(id)?.config;
}

/**
 * Get a full registry entry by id. Returns undefined if not found.
 */
export function getRaceEntry(id: string): RaceRegistryEntry | undefined {
  return registry.get(id);
}

/**
 * Get the original race file by race id. Undefined when the race was
 * registered without one. Read-only: do not modify the returned object.
 */
export function getRawBlueprint(id: string): RawRaceBlueprint | undefined {
  return rawBlueprints.get(id);
}

/**
 * List all registered races (for UI dropdowns).
 * Built-in races appear first, then user-loaded races alphabetically.
 */
export function listRaces(): RaceRegistryEntry[] {
  const entries = Array.from(registry.values());
  return entries.sort((a, b) => {
    if (a.builtIn !== b.builtIn) return a.builtIn ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Validate a raw JSON blueprint, convert it to RaceConfig, and register it.
 *
 * Returns the registry entry on success, or validation errors on failure.
 */
export function loadAndRegisterBlueprint(json: unknown): LoadBlueprintResult {
  // 0. Normalize field-name variants (nested race object, type→feature_type, etc.)
  normalizeRawBlueprint(json);

  // 1. Validate
  const validation: ValidationResult = validateRawBlueprint(json as RawRaceBlueprint);
  if (!validation.valid) {
    return { ok: false, errors: validation.errors };
  }

  const raw = json as RawRaceBlueprint;

  // 2. Convert
  const config = convertRawToRaceConfig(raw);

  // 3. Derive registry metadata from the blueprint
  const id = slugify(config.race_name);
  const raceType = raw.race_type ?? raw.surface_character ?? inferRaceType(config);
  const durationRange: [number, number] = [60, 180]; // default workout duration range

  // 4. Register
  const entry = registerRace(id, config, {
    name: config.race_name,
    raceType,
    durationRange,
    builtIn: false,
  });
  rawBlueprints.set(id, raw);

  return { ok: true, id, entry };
}

/**
 * Remove a user-loaded race from the registry.
 * Returns true if the race was removed, false if not found or built-in.
 */
export function unregisterRace(id: string): boolean {
  const entry = registry.get(id);
  if (!entry || entry.builtIn) return false;
  rawBlueprints.delete(id);
  return registry.delete(id);
}

/**
 * Get the number of registered races.
 */
export function registrySize(): number {
  return registry.size;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function inferRaceType(config: RaceConfig): string {
  // Count obstacle types across all sectors
  let cobbleCount = 0;
  let gravelCount = 0;
  let climbCount = 0;

  for (const sector of config.sectors) {
    cobbleCount += sector.cobbles.length;
    gravelCount += (sector.gravel?.length ?? 0);
    climbCount += sector.climbs.length;
  }

  if (gravelCount > cobbleCount && gravelCount > climbCount) return "Gravel Classic";
  if (cobbleCount > climbCount) return "Cobbled Classic";
  if (climbCount > 0) return "Mountain Classic";
  return "Road Race";
}

// ─── Seed Built-in Races from JSON ──────────────────────────────────────────
// Each JSON file is converted through the same pipeline as user uploads.
// To update a built-in race: replace packages/core/src/blueprints/data/<race>.json

function seedBuiltInRace(json: unknown, fallbackRaceType: string): void {
  normalizeRawBlueprint(json);
  const raw = json as RawRaceBlueprint;
  const config = convertRawToRaceConfig(raw);
  const id = slugify(config.race_name);
  const raceType = raw.race_type ?? raw.surface_character ?? fallbackRaceType;

  registerRace(id, config, {
    name: config.race_name,
    raceType,
    durationRange: [60, 180],
    builtIn: true,
  });
  rawBlueprints.set(id, raw);
}

seedBuiltInRace(tourOfFlandersData, "Cobbled Classic");
seedBuiltInRace(stradeBiancheData, "Gravel Classic");
seedBuiltInRace(parisRoubaixData, "Cobbled Classic");
seedBuiltInRace(amstelGoldRaceData, "Hilly Classic");
