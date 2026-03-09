/**
 * WattLap UI Constants
 *
 * Zone colors, thresholds, and default configurations.
 * Zone colors are the universal visual language across the entire app.
 */

// ─── 7-Zone Coggan Power Palette ────────────────────────────────────────────

export interface ZoneInfo {
  zone: number;
  name: string;
  color: string;
  ifMin: number;
  ifMax: number;
}

export const ZONE_COLORS = {
  z1: "#5A7256", // Active Recovery - Forest Green
  z2: "#8B7355", // Endurance - Bark Brown
  z3: "#B8904A", // Tempo - Golden Maple
  z4: "#D4A206", // Threshold - Autumn Gold
  z5: "#C47233", // VO2max - Burnt Orange
  z6: "#A31F00", // Anaerobic - Deep Maple Red
  z7: "#6F1000", // Neuromuscular - Dark Red Oxide
} as const;

export const ZONES: ZoneInfo[] = [
  { zone: 1, name: "Active Recovery", color: ZONE_COLORS.z1, ifMin: 0, ifMax: 0.55 },
  { zone: 2, name: "Endurance", color: ZONE_COLORS.z2, ifMin: 0.55, ifMax: 0.75 },
  { zone: 3, name: "Tempo", color: ZONE_COLORS.z3, ifMin: 0.75, ifMax: 0.90 },
  { zone: 4, name: "Threshold", color: ZONE_COLORS.z4, ifMin: 0.90, ifMax: 1.05 },
  { zone: 5, name: "VO2max", color: ZONE_COLORS.z5, ifMin: 1.05, ifMax: 1.20 },
  { zone: 6, name: "Anaerobic", color: ZONE_COLORS.z6, ifMin: 1.20, ifMax: 1.50 },
  { zone: 7, name: "Neuromuscular", color: ZONE_COLORS.z7, ifMin: 1.50, ifMax: Infinity },
];

/**
 * Get zone info for a given power and CP.
 */
export function getZone(power: number, cp: number): ZoneInfo {
  const intensityFactor = cp > 0 ? power / cp : 0;
  for (let i = ZONES.length - 1; i >= 0; i--) {
    if (intensityFactor >= ZONES[i]!.ifMin) {
      return ZONES[i]!;
    }
  }
  return ZONES[0]!;
}

/**
 * Get zone color for a given power and CP.
 */
export function getZoneColor(power: number, cp: number): string {
  return getZone(power, cp).color;
}

// ─── XSS System Colors ─────────────────────────────────────────────────────

export const XSS_COLORS = {
  low: ZONE_COLORS.z2,   // Bark Brown — aerobic/oxidative
  high: ZONE_COLORS.z5,  // Burnt Orange — glycolytic
  peak: ZONE_COLORS.z7,  // Dark Red Oxide — PCr/alactic
} as const;

// ─── Grade Colors (Pass/Fail) ───────────────────────────────────────────────

export const GRADE_COLORS: Record<string, string> = {
  PASS: "#5A7256", // Forest Green
  FAIL: "#A31F00", // Deep Maple Red
};

// ─── Quality Colors (Pass/Fail) ─────────────────────────────────────────────

export const QUALITY_COLORS: Record<string, string> = {
  PASS: "#5A7256",
  FAIL: "#A31F00",
};

// ─── Default Athlete Profile ────────────────────────────────────────────────

export const DEFAULT_ATHLETE = {
  name: "",
  PP: 900,
  HIE: 25, // kJ (displayed), stored as joules × 1000 for core
  CP: 250,
};

// ─── Input Validation Ranges ────────────────────────────────────────────────

export const INPUT_RANGES = {
  PP: { min: 400, max: 2000 },
  HIE: { min: 5, max: 50 },   // kJ
  CP: { min: 100, max: 500 },
  duration: { min: 60, max: 180 }, // Tour of Flanders range
  FTP: { min: 80, max: 500 },
  sprintPower: { min: 400, max: 2500 },
  bodyWeight: { min: 40, max: 150 }, // kg
};

// ─── Athlete Input Tier Options ─────────────────────────────────────────────

export const TIER_OPTIONS = [
  { value: "direct" as const, label: "I Know" },
  { value: "ftp" as const, label: "From FTP" },
  { value: "estimate" as const, label: "Estimate" },
];

export const RIDER_TYPES = [
  { value: "tt" as const, label: "Time Trialist" },
  { value: "all-rounder" as const, label: "All-Rounder" },
  { value: "sprinter" as const, label: "Sprinter" },
];

export const FITNESS_LEVELS = [
  { value: "recreational" as const, label: "Recreational" },
  { value: "regular" as const, label: "Regular" },
  { value: "competitive" as const, label: "Competitive" },
];

// ─── Difficulty Level Labels ────────────────────────────────────────────────

export const DIFFICULTY_LEVELS = [
  { value: "L1" as const, label: "Endurance", color: ZONE_COLORS.z2 },
  { value: "L2" as const, label: "Race Prep", color: ZONE_COLORS.z4 },
  { value: "L3" as const, label: "Full Gas", color: ZONE_COLORS.z6 },
];

// ─── Chart Settings ─────────────────────────────────────────────────────────

/** Aggregate power data into N-second buckets for performance */
export const CHART_BUCKET_SECONDS = 5;
