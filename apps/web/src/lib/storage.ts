/**
 * localStorage helpers for athlete profile persistence.
 *
 * V2 schema adds tier, ftpInputs, and estimateInputs.
 * V1 profiles load fine — new fields default to undefined.
 */

import type { InputTier, RiderType, FitnessLevel } from "./signature-derivation";

const STORAGE_KEY = "wattlap_athlete_profile";

export interface StoredProfile {
  name: string;
  PP: number;
  HIE: number; // kJ
  CP: number;
  // V2 additions (optional for backward compat with V1)
  tier?: InputTier;
  ftpInputs?: {
    ftp: number;
    sprintPower?: number;
    riderType: RiderType;
  };
  estimateInputs?: {
    bodyWeightKg: number;
    fitnessLevel: FitnessLevel;
    riderType: RiderType;
  };
}

/**
 * Load athlete profile from localStorage.
 * Returns null if no profile is saved.
 */
export function loadProfile(): StoredProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // Basic validation — PP/HIE/CP must be numbers (V1 compat)
    if (
      typeof parsed.PP === "number" &&
      typeof parsed.HIE === "number" &&
      typeof parsed.CP === "number"
    ) {
      return parsed as StoredProfile;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Save athlete profile to localStorage.
 */
export function saveProfile(profile: StoredProfile): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Silently fail on storage errors (quota exceeded, etc.)
  }
}
