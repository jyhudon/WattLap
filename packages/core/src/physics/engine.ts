import type { FitnessSignature, StepResult, StrainResult, WorkAllocation } from "../types/index.js";
import { TAU_BASE, TAU_MIN, TAU_SCALE, K_STRAIN_DAMPING } from "./constants.js";

/**
 * Simulate one second of power output.
 *
 * W' depletion is LINEAR when power >= CP.
 * W' recovery is EXPONENTIAL with VARIABLE tau when power < CP.
 * MPA uses the MODIFIED 3P model (squared term).
 *
 * Source: Spec Section 8, Physics Equations (VALIDATED)
 *
 * @param power  - Current power output in watts
 * @param current_mpa - Current MPA in watts (unused for recalc, kept for API symmetry)
 * @param wp_balance - Current W' balance in joules
 * @param athlete - Athlete fitness signature
 * @returns Updated MPA and W' balance
 */
export function simulateSecond(
  power: number,
  current_mpa: number,
  wp_balance: number,
  athlete: FitnessSignature,
): StepResult {
  const { PP, HIE, CP } = athlete;
  const HIE_kJ = HIE / 1000;

  let new_wp_balance: number;
  let wp_expended_kJ: number;

  if (power >= CP) {
    // LINEAR depletion: (power - CP) joules per second
    new_wp_balance = wp_balance - (power - CP);
    new_wp_balance = Math.max(0, new_wp_balance);
  } else {
    // EXPONENTIAL recovery with variable tau (scaled by TAU_SCALE)
    const D_TP = CP - power;
    const tau = (TAU_BASE * Math.exp(-0.01 * D_TP) + TAU_MIN) * TAU_SCALE;
    const recovery_rate_kJ = ((HIE - wp_balance) / 1000) / tau;
    new_wp_balance = wp_balance + recovery_rate_kJ * 1000;
    new_wp_balance = Math.min(new_wp_balance, HIE);
  }

  // Compute W' expended in kJ
  wp_expended_kJ = (HIE - new_wp_balance) / 1000;

  // MPA: Modified 3P (SQUARED)
  // MPA = PP - (PP - CP) × (W'exp / HIE_kJ)²
  const ratio = HIE_kJ > 0 ? wp_expended_kJ / HIE_kJ : 0;
  let mpa = PP - (PP - CP) * ratio * ratio;

  // Enforce bounds: CP ≤ MPA ≤ PP
  mpa = Math.max(CP, Math.min(PP, mpa));

  return { mpa, wp_balance: new_wp_balance };
}

/**
 * Calculate strain metrics for a single second.
 *
 * Returns both DAMPED values (for XSS accumulation) and FRESH values
 * (for Difficulty Score calculation).
 *
 * Published model (Eq 11): k_full = (PP - MPA + CP) / (PP - P + CP)
 * Fresh baseline:          k_fresh = CP / (PP - P + CP)
 * Damped (calibrated):     k = k_fresh + w × (k_full − k_fresh),  w = 0.26
 *
 * The published model overestimates XSS by ~19% vs real-ride ground truth.
 * Calibrated w = 0.26 achieves avg |err| = 2.1% across 4 rides.
 * DS uses fresh k (w = 0), achieving avg |err| = 2.7% across 4 rides.
 *
 * strain_rate = k × Power                            [3D Paper Eq 12]
 * xss_per_second = strain_rate × (PP / CP²) × (100 / 3600)  [Eq 13]
 *
 * Source: Spec Section 8, Equations 4-6 (calibrated)
 */
export function calculateStrain(
  power: number,
  mpa: number,
  athlete: FitnessSignature,
): StrainResult {
  const { PP, CP } = athlete;

  if (power === 0) {
    return {
      k_strain: 0, strain_rate: 0, xss_per_second: 0,
      k_strain_fresh: 0, strain_rate_fresh: 0, xss_per_second_fresh: 0,
    };
  }

  const denominator = PP - power + CP;

  // Fresh k: no fatigue amplification (used for DS)
  const k_fresh = denominator > 0 ? CP / denominator : 1;

  // Full published k: with fatigue amplification [Eq 11]
  const k_full = denominator > 0 ? (PP - mpa + CP) / denominator : 1;

  // Damped k: interpolation between fresh and full (used for XSS)
  let k_strain = k_fresh + K_STRAIN_DAMPING * (k_full - k_fresh);
  k_strain = Math.max(0, k_strain); // floor at 0, no upper clamp

  // Strain rates
  const strain_rate = k_strain * power;
  const strain_rate_fresh = Math.max(0, k_fresh) * power;

  // XSS per second with normalization factor
  // NormFactor = (PP / CP²) × (100 / 3600)
  const norm_factor = (PP / (CP * CP)) * (100 / 3600);
  const xss_per_second = strain_rate * norm_factor;
  const xss_per_second_fresh = strain_rate_fresh * norm_factor;

  return {
    k_strain, strain_rate, xss_per_second,
    k_strain_fresh: Math.max(0, k_fresh), strain_rate_fresh, xss_per_second_fresh,
  };
}

/**
 * Calculate power allocation across the three energy systems.
 *
 * Below CP: 100% aerobic (low)
 * Above CP:
 *   P_CP  = CP                          [3D Paper Eq 8]
 *   P_Pmax = (P - CP)² / (PP - CP)      [3D Paper Eq 9]
 *   P_W'  = (P - CP) - P_Pmax           [3D Paper Eq 10]
 *
 * Source: Spec Section 8, Equations 1-3 (System Power Contributions)
 */
export function calculateWorkAllocation(
  power: number,
  athlete: FitnessSignature,
): WorkAllocation {
  const { PP, CP } = athlete;

  if (power <= CP) {
    return { low: power, high: 0, peak: 0 };
  }

  const above_cp = power - CP;
  const pp_minus_cp = PP - CP;

  // P_Pmax = (P - CP)² / (PP - CP)
  const peak = pp_minus_cp > 0 ? (above_cp * above_cp) / pp_minus_cp : 0;

  // P_W' = (P - CP) - P_Pmax
  const high = above_cp - peak;

  return { low: CP, high, peak };
}
