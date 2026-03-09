/**
 * Athlete Signature Derivation
 *
 * Pure functions to derive PP/HIE/CP from alternative inputs.
 * No React dependencies — just math.
 *
 * Three input tiers:
 *   1. "direct" — user enters PP/HIE/CP directly (no derivation)
 *   2. "ftp"    — derive from FTP + optional sprint power + rider type
 *   3. "estimate" — derive from body weight + fitness level + rider type
 */

// ─── Types ──────────────────────────────────────────────────────────────────

export type InputTier = "direct" | "ftp" | "estimate";
export type RiderType = "tt" | "all-rounder" | "sprinter";
export type FitnessLevel = "recreational" | "regular" | "competitive";

export interface FTPInputs {
  ftp: number;            // watts
  sprintPower?: number;   // watts (optional — max sprint)
  riderType: RiderType;
}

export interface EstimateInputs {
  bodyWeightKg: number;
  fitnessLevel: FitnessLevel;
  riderType: RiderType;
}

export interface DerivedSignature {
  PP: number;   // watts
  HIE: number;  // kJ
  CP: number;   // watts
}

// ─── Lookup Tables ──────────────────────────────────────────────────────────

/**
 * HIE by rider type (kJ).
 *
 * TT riders: lower anaerobic capacity, higher sustained output
 * All-rounders: balanced
 * Sprinters: high anaerobic capacity
 */
const HIE_BY_RIDER_TYPE: Record<RiderType, number> = {
  "tt": 17,
  "all-rounder": 21,
  "sprinter": 27,
};

/**
 * W/kg estimates by fitness level.
 *
 * These are population-average starting points.
 * CP W/kg maps to sustainable power; PP W/kg maps to peak sprint.
 */
const WPERKG_TABLE: Record<FitnessLevel, { cpWkg: number; ppWkg: number }> = {
  "recreational":  { cpWkg: 2.5, ppWkg: 10 },
  "regular":       { cpWkg: 3.2, ppWkg: 12 },
  "competitive":   { cpWkg: 4.0, ppWkg: 14 },
};

// ─── Derivation Functions ───────────────────────────────────────────────────

/**
 * Derive fitness signature from FTP-based inputs.
 *
 * - CP = FTP (direct equivalence)
 * - PP = sprint power if provided, else 3.5 × FTP
 * - HIE = rider type lookup
 */
export function deriveFromFTP(inputs: FTPInputs): DerivedSignature {
  const CP = Math.round(inputs.ftp);
  const PP = inputs.sprintPower
    ? Math.round(inputs.sprintPower)
    : Math.round(3.5 * inputs.ftp);
  const HIE = HIE_BY_RIDER_TYPE[inputs.riderType];

  return { PP, HIE, CP };
}

/**
 * Derive fitness signature from body weight estimate.
 *
 * - CP = cpWkg × bodyWeight
 * - PP = ppWkg × bodyWeight
 * - HIE = rider type lookup
 */
export function deriveFromEstimate(inputs: EstimateInputs): DerivedSignature {
  const { cpWkg, ppWkg } = WPERKG_TABLE[inputs.fitnessLevel];
  const CP = Math.round(cpWkg * inputs.bodyWeightKg);
  const PP = Math.round(ppWkg * inputs.bodyWeightKg);
  const HIE = HIE_BY_RIDER_TYPE[inputs.riderType];

  return { PP, HIE, CP };
}
