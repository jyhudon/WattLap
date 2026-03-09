/**
 * XSS Target Calculation
 *
 * Computes per-sector XSS targets (low/high/peak/total) from:
 *   - Focus duration (from difficulty overlay, per sector)
 *   - Sector duration
 *   - Athlete's fitness signature
 *
 * Uses the validated physics from Section 8 to compute XSS rates at
 * the focus-duration power point on the athlete's power-duration curve.
 *
 * Source: Spec Section 6, lines 642-774 — XSS Target Calculation
 */
import type { FitnessSignature, XSSTargets } from "../types/index.js";
import { calculateStrain, calculateWorkAllocation } from "../physics/index.js";

/**
 * Step 1: Compute focus power from the power-duration curve.
 *
 * P_f = [HIE × PP + t_f × (PP - CP) × CP] / [HIE + t_f × (PP - CP)]
 */
export function calculateFocusPower(
  focusDurationS: number,
  athlete: FitnessSignature,
): number {
  const { PP, CP, HIE } = athlete;
  const ppMinusCp = PP - CP;
  const numerator = HIE * PP + focusDurationS * ppMinusCp * CP;
  const denominator = HIE + focusDurationS * ppMinusCp;
  return denominator > 0 ? numerator / denominator : CP;
}

/**
 * Calculate XSS targets for a sector.
 *
 * Steps:
 *  1. Compute focus power from focus duration
 *  2. Compute k_strain at fresh MPA (PP) — represents idealized steady-state
 *  3. Compute work allocation ratios
 *  4. Compute XSS rates per second using NormFactor
 *  5. Scale by sector duration
 *
 * Uses fresh MPA (PP) for the k_strain calculation. The optimizer's actual
 * XSS accumulation exceeds these targets because:
 *   - MPA drops during supra-threshold events → higher k_strain → more XSS
 *   - Recovery/tempo periods generate sub-threshold Low XSS that accumulates
 * The optimizer's gap-filling loop is responsible for stopping before overshoot,
 * using dynamic XSS budgets that account for closing-phase and recovery XSS.
 */
export function calculateSectorXSSTargets(
  focusDurationS: number,
  sectorDurationS: number,
  athlete: FitnessSignature,
): XSSTargets {
  const focusPower = calculateFocusPower(focusDurationS, athlete);

  const { strain_rate } = calculateStrain(focusPower, athlete.PP, athlete);
  const { low, high, peak } = calculateWorkAllocation(focusPower, athlete);

  const normFactor = (athlete.PP / (athlete.CP * athlete.CP)) * (100 / 3600);

  // XSS rates per second (weighted by system contribution)
  const lowRatePerS = focusPower > 0
    ? (strain_rate * (low / focusPower)) * normFactor
    : 0;
  const highRatePerS = focusPower > 0
    ? (strain_rate * (high / focusPower)) * normFactor
    : 0;
  const peakRatePerS = focusPower > 0
    ? (strain_rate * (peak / focusPower)) * normFactor
    : 0;

  // Scale to sector duration
  const sectorLow = lowRatePerS * sectorDurationS;
  const sectorHigh = highRatePerS * sectorDurationS;
  const sectorPeak = peakRatePerS * sectorDurationS;
  const sectorTotal = sectorLow + sectorHigh + sectorPeak;

  return {
    low: sectorLow,
    high: sectorHigh,
    peak: sectorPeak,
    total: sectorTotal,
  };
}
