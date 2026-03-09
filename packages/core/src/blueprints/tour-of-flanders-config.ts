/**
 * Tour of Flanders 2026 — Race Config
 *
 * Concrete race definition with 6 sectors, 16 climbs + 6 cobble sections = 22 obstacles.
 * Each obstacle has per-instance IF ranges, XSSR ranges, duration ranges, and gap timing.
 *
 * The Architect scales this config to fit any target duration (60-180 min) using
 * the scaleTimeline algorithm. IF and XSSR values stay as-is; only durations and
 * gaps are scaled.
 *
 * Source: references/Tour of Flanders.json
 */
import type { RaceConfig } from "../types/index.js";

export const TOUR_OF_FLANDERS_CONFIG: RaceConfig = {
  race_name: "Tour of Flanders",
  edition: 2026,
  total_duration_min: 375.0,

  sectors: [
    // ─── Sector 1: Approach & Early Cobbles ──────────────────────────────
    {
      id: 1,
      name: "Approach & Early Cobbles",
      duration_min: 180,
      duration_share: 0.48,
      if_avg: 0.75,
      xssr_est: 70,
      climbs: [],
      cobbles: [
        {
          name: "Lippenhovestraat",
          type: "cobble",
          duration_range_min: [4, 5],
          if_range: [0.9, 1.1],
          xssr_range: [80, 100],
          gap_to_next_min: 0.5,
          character: "mixed",
          surface: "cobbles",
        },
        {
          name: "Paddestraat",
          type: "cobble",
          duration_range_min: [6, 7],
          if_range: [0.95, 1.15],
          xssr_range: [90, 110],
          gap_to_next_min: 39.3,
          character: "mixed",
          surface: "cobbles",
        },
      ],
      events: [
        {
          name: "Neutral start",
          description: "Controlled rollout from Antwerp",
          duration_min: 10,
          if_profile: {
            type: "ramp",
            if_start: 0.6,
            if_end: 0.8,
          },
        },
      ],
    },

    // ─── Sector 2: Opening Hellingen ─────────────────────────────────────
    {
      id: 2,
      name: "Opening Hellingen",
      duration_min: 25,
      duration_share: 0.0667,
      if_avg: 0.9,
      xssr_est: 90,
      climbs: [
        {
          name: "Oude Kwaremont (1st)",
          type: "climb",
          duration_range_min: [3.5, 4.5],
          if_range: [1.1, 1.2],
          xssr_range: [110, 130],
          gap_to_next_min: 18.7,
          character: "grinder",
          surface: "mixed",
        },
        {
          name: "Eikenberg",
          type: "climb",
          duration_range_min: [2.0, 2.5],
          if_range: [1.15, 1.25],
          xssr_range: [115, 135],
          gap_to_next_min: 0.4,
          character: "sustained",
          surface: "cobbles",
        },
        {
          name: "Wolvenberg",
          type: "climb",
          duration_range_min: [1.0, 1.5],
          if_range: [1.3, 1.5],
          xssr_range: [130, 160],
          gap_to_next_min: 4.0,
          character: "explosive",
          surface: "cobbles",
        },
      ],
      cobbles: [
        {
          name: "Holleweg",
          type: "cobble",
          duration_range_min: [3.0, 3.5],
          if_range: [1.0, 1.15],
          xssr_range: [95, 110],
          gap_to_next_min: 2.0,
          character: "mixed",
          surface: "cobbles",
        },
      ],
      events: [],
    },

    // ─── Sector 3: Attritional Middle ────────────────────────────────────
    {
      id: 3,
      name: "Attritional Middle",
      duration_min: 40,
      duration_share: 0.1067,
      if_avg: 0.95,
      xssr_est: 100,
      climbs: [
        {
          name: "Molenberg",
          type: "climb",
          duration_range_min: [1.0, 1.3],
          if_range: [1.25, 1.45],
          xssr_range: [130, 160],
          gap_to_next_min: 4.8,
          character: "explosive",
          surface: "cobbles",
        },
        {
          name: "Marlboroughstraat",
          type: "climb",
          duration_range_min: [1.7, 2.1],
          if_range: [1.05, 1.15],
          xssr_range: [100, 120],
          gap_to_next_min: 4.2,
          character: "sustained",
          surface: "tarmac",
        },
        {
          name: "Berendries",
          type: "climb",
          duration_range_min: [1.7, 2.1],
          if_range: [1.2, 1.35],
          xssr_range: [120, 140],
          gap_to_next_min: 10.4,
          character: "sustained",
          surface: "tarmac",
        },
        {
          name: "Valkenberg",
          type: "climb",
          duration_range_min: [1.0, 1.3],
          if_range: [1.3, 1.5],
          xssr_range: [130, 160],
          gap_to_next_min: 16.3,
          character: "explosive",
          surface: "tarmac",
        },
      ],
      cobbles: [
        {
          name: "Kerkgate",
          type: "cobble",
          duration_range_min: [6.0, 7.0],
          if_range: [1.0, 1.1],
          xssr_range: [90, 105],
          gap_to_next_min: 0.5,
          character: "mixed",
          surface: "cobbles",
        },
        {
          name: "Jagerij",
          type: "cobble",
          duration_range_min: [2.0, 2.5],
          if_range: [1.0, 1.1],
          xssr_range: [90, 105],
          gap_to_next_min: 7.0,
          character: "mixed",
          surface: "cobbles",
        },
      ],
      events: [],
    },

    // ─── Sector 4: Pre-Finale ────────────────────────────────────────────
    {
      id: 4,
      name: "Pre-Finale",
      duration_min: 35,
      duration_share: 0.0933,
      if_avg: 0.88,
      xssr_est: 85,
      climbs: [
        {
          name: "Berg Ten Houte",
          type: "climb",
          duration_range_min: [2.0, 2.5],
          if_range: [1.2, 1.4],
          xssr_range: [120, 145],
          gap_to_next_min: 11.5,
          character: "sustained",
          surface: "tarmac",
        },
        {
          name: "Nieuwe Kruisberg/Hotond",
          type: "climb",
          duration_range_min: [4.5, 5.0],
          if_range: [1.05, 1.15],
          xssr_range: [100, 120],
          gap_to_next_min: 9.7,
          character: "grinder",
          surface: "tarmac",
        },
      ],
      cobbles: [],
      events: [],
    },

    // ─── Sector 5: Finale Circuit ────────────────────────────────────────
    {
      id: 5,
      name: "Finale Circuit",
      duration_min: 50,
      duration_share: 0.1333,
      if_avg: 1.03,
      xssr_est: 120,
      climbs: [
        {
          name: "Oude Kwaremont (2nd)",
          type: "climb",
          duration_range_min: [2.8, 3.5],
          if_range: [1.25, 1.4],
          xssr_range: [130, 155],
          gap_to_next_min: 1.8,
          character: "sustained",
          surface: "mixed",
        },
        {
          name: "Paterberg (1st)",
          type: "climb",
          duration_range_min: [0.8, 1.1],
          if_range: [1.55, 1.8],
          xssr_range: [160, 200],
          gap_to_next_min: 8.1,
          character: "explosive",
          surface: "cobbles",
        },
        {
          name: "Koppenberg",
          type: "climb",
          duration_range_min: [1.5, 1.9],
          if_range: [1.6, 2.0],
          xssr_range: [170, 210],
          gap_to_next_min: 4.8,
          character: "explosive",
          surface: "cobbles",
        },
        {
          name: "Taaienberg",
          type: "climb",
          duration_range_min: [1.0, 1.3],
          if_range: [1.25, 1.5],
          xssr_range: [130, 165],
          gap_to_next_min: 13.3,
          character: "punchy",
          surface: "tarmac",
        },
        {
          name: "Oude Kruisberg/Hotond",
          type: "climb",
          duration_range_min: [4.5, 5.0],
          if_range: [1.1, 1.2],
          xssr_range: [110, 130],
          gap_to_next_min: 9.7,
          character: "grinder",
          surface: "tarmac",
        },
      ],
      cobbles: [
        {
          name: "Mariaborrestraat",
          type: "cobble",
          duration_range_min: [1.0, 1.5],
          if_range: [1.0, 1.1],
          xssr_range: [90, 105],
          gap_to_next_min: 5.5,
          character: "mixed",
          surface: "cobbles",
        },
      ],
      events: [],
    },

    // ─── Sector 6: Decisive Endgame ──────────────────────────────────────
    {
      id: 6,
      name: "Decisive Endgame",
      duration_min: 45,
      duration_share: 0.12,
      if_avg: 1.06,
      xssr_est: 130,
      climbs: [
        {
          name: "Oude Kwaremont (3rd)",
          type: "climb",
          duration_range_min: [2.8, 3.2],
          if_range: [1.35, 1.55],
          xssr_range: [140, 170],
          gap_to_next_min: 1.8,
          character: "sustained",
          surface: "mixed",
        },
        {
          name: "Paterberg (2nd)",
          type: "climb",
          duration_range_min: [0.8, 1.0],
          if_range: [1.7, 2.0],
          xssr_range: [180, 220],
          gap_to_next_min: 17.5,
          character: "explosive",
          surface: "cobbles",
        },
      ],
      cobbles: [],
      events: [],
    },
  ],

  // Focus durations define the XSS composition per sector per difficulty.
  // Longer focus → lower intensity, more aerobic (Low XSS).
  // Shorter focus → higher intensity, more anaerobic (Peak XSS).
  focus_durations: {
    L1: {
      sector_1: 1800, // 30 min — easy endurance approach
      sector_2: 1200, // 20 min — moderate endurance
      sector_3: 600,  // 10 min — tempo/threshold
      sector_4: 900,  // 15 min — sustained tempo
      sector_5: 480,  //  8 min — hard threshold
      sector_6: 360,  //  6 min — hard but manageable finale
    },
    L2: {
      sector_1: 1200, // 20 min — endurance/positioning
      sector_2: 480,  //  8 min — threshold efforts
      sector_3: 300,  //  5 min — VO2max selection
      sector_4: 600,  // 10 min — diesel grind
      sector_5: 240,  //  4 min — hard VO2max
      sector_6: 180,  //  3 min — sprint finale
    },
    L3: {
      sector_1: 600,  // 10 min — aggressive from start
      sector_2: 300,  //  5 min — hard threshold
      sector_3: 180,  //  3 min — deep VO2max
      sector_4: 300,  //  5 min — punishing grind
      sector_5: 120,  //  2 min — sprint efforts
      sector_6: 90,   //  1.5 min — full sprint endgame
    },
  },
};
