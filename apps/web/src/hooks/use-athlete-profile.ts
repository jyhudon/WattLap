"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { loadProfile, saveProfile, type StoredProfile } from "@/lib/storage";
import { DEFAULT_ATHLETE, INPUT_RANGES } from "@/lib/constants";
import {
  type InputTier,
  type FTPInputs,
  type EstimateInputs,
  type DerivedSignature,
  deriveFromFTP,
  deriveFromEstimate,
} from "@/lib/signature-derivation";

export interface AthleteProfile {
  name: string;
  PP: number;
  HIE: number; // kJ
  CP: number;
}

const DEFAULT_FTP_INPUTS: FTPInputs = {
  ftp: 250,
  riderType: "all-rounder",
};

const DEFAULT_ESTIMATE_INPUTS: EstimateInputs = {
  bodyWeightKg: 75,
  fitnessLevel: "regular",
  riderType: "all-rounder",
};

/**
 * Hook for managing athlete profile state with localStorage persistence.
 *
 * Supports three input tiers:
 *   - "direct": user enters PP/HIE/CP manually
 *   - "ftp": derives from FTP + optional sprint + rider type
 *   - "estimate": derives from body weight + fitness level + rider type
 *
 * Debounces saves by 500ms.
 */
export function useAthleteProfile() {
  const [profile, setProfile] = useState<AthleteProfile>(DEFAULT_ATHLETE);
  const [tier, setTierState] = useState<InputTier>("direct");
  const [ftpInputs, setFtpInputs] = useState<FTPInputs>(DEFAULT_FTP_INPUTS);
  const [estimateInputs, setEstimateInputs] = useState<EstimateInputs>(DEFAULT_ESTIMATE_INPUTS);
  const [isLoaded, setIsLoaded] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ─── Load from localStorage on mount ────────────────────────────────────

  useEffect(() => {
    const saved = loadProfile();
    if (saved) {
      setProfile({
        name: saved.name ?? "",
        PP: saved.PP,
        HIE: saved.HIE,
        CP: saved.CP,
      });
      if (saved.tier) setTierState(saved.tier);
      if (saved.ftpInputs) setFtpInputs(saved.ftpInputs);
      if (saved.estimateInputs) setEstimateInputs(saved.estimateInputs);
    }
    setIsLoaded(true);
  }, []);

  // ─── Debounced save ─────────────────────────────────────────────────────

  const debouncedSave = useCallback((data: StoredProfile) => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      saveProfile(data);
    }, 500);
  }, []);

  /** Build the full StoredProfile from current state */
  const buildStoredProfile = useCallback(
    (p: AthleteProfile, t: InputTier, ftp: FTPInputs, est: EstimateInputs): StoredProfile => ({
      ...p,
      tier: t,
      ftpInputs: ftp,
      estimateInputs: est,
    }),
    [],
  );

  // ─── Derivation ─────────────────────────────────────────────────────────

  const derivedSignature: DerivedSignature | undefined =
    tier === "ftp"
      ? deriveFromFTP(ftpInputs)
      : tier === "estimate"
        ? deriveFromEstimate(estimateInputs)
        : undefined;

  // Sync derived values into profile when tier inputs change
  useEffect(() => {
    if (!isLoaded) return;
    if (!derivedSignature) return;

    setProfile((prev) => {
      const next = {
        ...prev,
        PP: derivedSignature.PP,
        HIE: derivedSignature.HIE,
        CP: derivedSignature.CP,
      };
      return next;
    });
  }, [derivedSignature?.PP, derivedSignature?.HIE, derivedSignature?.CP, isLoaded]);

  // Save whenever profile, tier, or tier inputs change (after load)
  useEffect(() => {
    if (!isLoaded) return;
    debouncedSave(buildStoredProfile(profile, tier, ftpInputs, estimateInputs));
  }, [profile, tier, ftpInputs, estimateInputs, isLoaded, debouncedSave, buildStoredProfile]);

  // ─── Update handlers ───────────────────────────────────────────────────

  /** Update a direct-tier field (PP/HIE/CP/name) */
  const updateField = useCallback(
    (field: keyof AthleteProfile, value: string | number) => {
      setProfile((prev) => ({ ...prev, [field]: value }));
    },
    [],
  );

  /** Switch tier */
  const setTier = useCallback(
    (newTier: InputTier) => {
      setTierState(newTier);
    },
    [],
  );

  /** Update an FTP-tier field */
  const updateFtpField = useCallback(
    (field: keyof FTPInputs, value: number | string | undefined) => {
      setFtpInputs((prev) => ({ ...prev, [field]: value }));
    },
    [],
  );

  /** Update an estimate-tier field */
  const updateEstimateField = useCallback(
    (field: keyof EstimateInputs, value: number | string) => {
      setEstimateInputs((prev) => ({ ...prev, [field]: value }));
    },
    [],
  );

  // ─── Validation ─────────────────────────────────────────────────────────

  const validationErrors: Record<string, string> = {};

  if (tier === "direct") {
    if (profile.PP <= profile.CP) {
      validationErrors.PP = "PP must be greater than CP";
    }
    if (profile.HIE <= 0) {
      validationErrors.HIE = "HIE must be greater than 0";
    }
    if (profile.CP <= 0) {
      validationErrors.CP = "CP must be greater than 0";
    }
  } else if (tier === "ftp") {
    if (ftpInputs.ftp < INPUT_RANGES.FTP.min || ftpInputs.ftp > INPUT_RANGES.FTP.max) {
      validationErrors.ftp = `FTP must be ${INPUT_RANGES.FTP.min}–${INPUT_RANGES.FTP.max}W`;
    }
    if (
      ftpInputs.sprintPower !== undefined &&
      ftpInputs.sprintPower > 0 &&
      ftpInputs.sprintPower <= ftpInputs.ftp
    ) {
      validationErrors.sprintPower = "Sprint power must exceed FTP";
    }
  } else if (tier === "estimate") {
    if (
      estimateInputs.bodyWeightKg < INPUT_RANGES.bodyWeight.min ||
      estimateInputs.bodyWeightKg > INPUT_RANGES.bodyWeight.max
    ) {
      validationErrors.bodyWeight = `Weight must be ${INPUT_RANGES.bodyWeight.min}–${INPUT_RANGES.bodyWeight.max}kg`;
    }
  }

  // Always check final signature is valid (derived or direct)
  if (profile.PP <= profile.CP && !validationErrors.PP) {
    validationErrors._derived = "Derived PP must exceed CP";
  }

  const isValid = Object.keys(validationErrors).length === 0;

  // ─── Return ─────────────────────────────────────────────────────────────

  return {
    profile,
    updateField,
    isLoaded,
    isValid,
    validationErrors,
    // Tier system
    tier,
    setTier,
    ftpInputs,
    updateFtpField,
    estimateInputs,
    updateEstimateField,
    derivedSignature,
  };
}
