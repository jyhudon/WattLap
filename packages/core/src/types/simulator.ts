/**
 * Simulator state tracked second-by-second.
 * Source: Spec Section 8 "State Variables"
 */
export interface SimulatorState {
  /** Current W' remaining in joules */
  wp_balance: number;
  /** W' expended since start in kJ */
  wp_expended: number;
  /** Current Maximum Power Available in watts */
  mpa: number;
  /** Low intensity strain score */
  xss_low: number;
  /** High intensity strain score */
  xss_high: number;
  /** Peak intensity strain score */
  xss_peak: number;
  /** EWMA of XSS rate for Difficulty Score calculation */
  ds_ewma: number;
  /** Elapsed time in seconds */
  elapsed_seconds: number;
}

/**
 * Result of a single simulation step.
 */
export interface StepResult {
  /** Updated MPA in watts */
  mpa: number;
  /** Updated W' balance in joules */
  wp_balance: number;
}

/**
 * Result of strain calculation for a single second.
 *
 * Contains both damped values (for XSS accumulation) and fresh values
 * (for Difficulty Score calculation). The damped k_strain interpolates
 * between fresh and full published k using the calibrated damping weight.
 */
export interface StrainResult {
  /** Damped k_strain for XSS: k_fresh + w × (k_full − k_fresh) */
  k_strain: number;
  /** Damped strain rate in watts (k_strain × power) — used for XSS */
  strain_rate: number;
  /** Damped XSS accumulated this second — used for XSS */
  xss_per_second: number;
  /** Fresh k_strain (no fatigue amplification): CP / (PP − P + CP) — used for DS */
  k_strain_fresh: number;
  /** Fresh strain rate: k_strain_fresh × power — used for DS */
  strain_rate_fresh: number;
  /** Fresh XSS per second — used for DS */
  xss_per_second_fresh: number;
}

/**
 * Work allocation across the three energy systems.
 */
export interface WorkAllocation {
  /** Power from aerobic/oxidative system (P_CP) in watts */
  low: number;
  /** Power from glycolytic system (P_W') in watts */
  high: number;
  /** Power from PCr/alactic system (P_Pmax) in watts */
  peak: number;
}
