/** Base recovery time constant in seconds. Validated against Xert. */
export const TAU_BASE = 546;

/** Minimum recovery time constant in seconds. Validated against Xert. */
export const TAU_MIN = 316;

/**
 * Recovery tau scaling factor.
 *
 * Calibrated against 4 real rides (avg XSS |err| 2.1%, DS |err| 2.7%).
 * Produces slightly faster recovery than the published model, keeping MPA
 * higher and reducing the fatigue-amplification overshoot observed with
 * the unscaled tau.
 */
export const TAU_SCALE = 0.87;

/**
 * k_strain damping weight.
 *
 * Interpolates between the fresh k (CP/(PP-P+CP)) and the full published
 * k ((PP-MPA+CP)/(PP-P+CP)):  k = k_fresh + w × (k_full − k_fresh).
 *
 * w = 0   → no fatigue amplification (matches DS ground truth)
 * w = 1   → full published model (overestimates XSS by ~19%)
 * w = 0.26 → calibrated against 4 rides, avg |err| 2.1%
 */
export const K_STRAIN_DAMPING = 0.26;

/** Difficulty Score EWMA window in seconds. */
export const DS_TAU = 300;
