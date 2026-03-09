/**
 * Fitness Signature — the three parameters that define an athlete's power profile.
 * Source: Spec Section 8 "Input Parameters"
 */
export interface FitnessSignature {
  /** Peak Power (Pmax) in watts */
  PP: number;
  /** High Intensity Energy (W') in joules */
  HIE: number;
  /** Critical Power (Threshold) in watts */
  CP: number;
}
