/**
 * Tour of Flanders Race Blueprint
 *
 * Character: Cobbled classic with sawtooth MPA pattern from repeated short,
 * steep climbs. Progressive fatigue through 5 sectors.
 *
 * 8 climbs based on real Tour of Flanders features, normalized for indoor
 * workout durations (60-180 min). Climb density per sector preserves the
 * race "feel" at any duration.
 *
 * Source: Spec Section 5, Session 005
 */
import type { RaceBlueprint } from "../types/index.js";

export const TOUR_OF_FLANDERS: RaceBlueprint = {
  race_metadata: {
    id: "tour-of-flanders",
    name: "Tour of Flanders",
    race_type: "cobbled-classic",
    character:
      "Cobbled classic with sawtooth MPA pattern from repeated short, steep climbs",
    blueprint_version: "1.0.0",
  },

  terrain_library: {
    climbs: [
      {
        id: "molenberg",
        name: "Molenberg",
        gradient_range_percent: [7, 12],
        duration_range_seconds: [30, 60],
        surface: "cobbles",
        character: "explosive",
      },
      {
        id: "oude-kwaremont",
        name: "Oude Kwaremont",
        gradient_range_percent: [4, 8],
        duration_range_seconds: [150, 240],
        surface: "mixed",
        character: "grinder",
      },
      {
        id: "paterberg",
        name: "Paterberg",
        gradient_range_percent: [12, 18],
        duration_range_seconds: [30, 60],
        surface: "cobbles",
        character: "explosive",
      },
      {
        id: "koppenberg",
        name: "Koppenberg",
        gradient_range_percent: [10, 16],
        duration_range_seconds: [60, 120],
        surface: "cobbles",
        character: "punchy",
      },
      {
        id: "taaienberg",
        name: "Taaienberg",
        gradient_range_percent: [6, 10],
        duration_range_seconds: [60, 120],
        surface: "tarmac",
        character: "sustained",
      },
      {
        id: "kruisberg",
        name: "Kruisberg",
        gradient_range_percent: [5, 9],
        duration_range_seconds: [90, 180],
        surface: "tarmac",
        character: "grinder",
      },
      {
        id: "kanarieberg",
        name: "Kanarieberg",
        gradient_range_percent: [8, 14],
        duration_range_seconds: [45, 90],
        surface: "tarmac",
        character: "punchy",
      },
      {
        id: "bosberg",
        name: "Bosberg",
        gradient_range_percent: [5, 8],
        duration_range_seconds: [60, 120],
        surface: "tarmac",
        character: "sustained",
      },
    ],
  },

  sectors: [
    {
      id: 1,
      name: "Neutral / Arm-Wrestle",
      duration_fraction: 0.35,
      mpa_pattern: {
        dip_count: 2,
        pattern_character: "stochastic",
        recovery_between_dips: "full",
      },
      terrain_rules: {
        climb_selection: {
          count_range: [2, 3],
          select_from_ids: [
            "molenberg",
            "kruisberg",
            "kanarieberg",
            "bosberg",
          ],
          selection_method: "random",
        },
      },
    },
    {
      id: 2,
      name: "Transition",
      duration_fraction: 0.22,
      mpa_pattern: {
        dip_count: 3,
        pattern_character: "progressive",
        recovery_between_dips: "partial",
      },
      terrain_rules: {
        climb_selection: {
          count_range: [2, 4],
          select_from_ids: [
            "taaienberg",
            "kruisberg",
            "oude-kwaremont",
            "kanarieberg",
          ],
          selection_method: "random",
        },
      },
    },
    {
      id: 3,
      name: "Race Ignites",
      duration_fraction: 0.19,
      mpa_pattern: {
        dip_count: 4,
        pattern_character: "sawtooth",
        recovery_between_dips: "minimal",
      },
      terrain_rules: {
        climb_selection: {
          count_range: [3, 5],
          select_from_ids: [
            "koppenberg",
            "oude-kwaremont",
            "taaienberg",
            "paterberg",
            "kanarieberg",
          ],
          selection_method: "random",
        },
      },
    },
    {
      id: 4,
      name: "Pre-Finale",
      duration_fraction: 0.12,
      mpa_pattern: {
        dip_count: 2,
        pattern_character: "sustained-drain",
        recovery_between_dips: "partial",
      },
      terrain_rules: {
        climb_selection: {
          count_range: [1, 2],
          select_from_ids: ["oude-kwaremont", "koppenberg", "taaienberg"],
          selection_method: "random",
        },
      },
    },
    {
      id: 5,
      name: "Finale",
      duration_fraction: 0.12,
      mpa_pattern: {
        dip_count: 2,
        pattern_character: "sawtooth",
        recovery_between_dips: "none",
      },
      terrain_rules: {
        climb_selection: {
          count_range: [2, 2],
          select_from_ids: ["oude-kwaremont", "paterberg"],
          selection_method: "sequential",
        },
      },
    },
  ],

  // Focus durations define the race CHARACTER per sector per difficulty.
  // Longer focus → lower intensity, more aerobic.
  // Shorter focus → higher intensity, more anaerobic.
  // These are race-specific: Tour of Flanders ends with explosive finale.
  focus_durations: {
    L1: {
      sector_1: 1800, // 30 min — easy endurance
      sector_2: 1200, // 20 min — moderate endurance
      sector_3: 600, //  10 min — tempo/threshold
      sector_4: 900, //  15 min — sustained tempo
      sector_5: 360, //   6 min — hard but manageable
    },
    L2: {
      sector_1: 1200, // 20 min — endurance/positioning
      sector_2: 480, //   8 min — threshold efforts
      sector_3: 300, //   5 min — VO2max selection
      sector_4: 600, //  10 min — diesel grind
      sector_5: 180, //   3 min — sprint finale
    },
    L3: {
      sector_1: 600, //  10 min — aggressive from start
      sector_2: 300, //   5 min — hard threshold
      sector_3: 180, //   3 min — deep VO2max
      sector_4: 300, //   5 min — punishing grind
      sector_5: 90, //  1.5 min — full sprint
    },
  },
};
