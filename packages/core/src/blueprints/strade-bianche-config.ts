/**
 * Strade Bianche 2026 — Race Config
 *
 * Generated from references/strade_Bianche.json via the raw blueprint converter.
 * 10 sectors, climbs + gravel sections, no cobbled pavé.
 *
 * The Architect scales this config to fit any target duration (60-180 min).
 */
import type { RawRaceBlueprint } from "./raw-blueprint-schema.js";
import { convertRawToRaceConfig } from "./convert-blueprint.js";
import type { RaceConfig } from "../types/index.js";

/**
 * Strade Bianche raw blueprint data (matches the JSON reference).
 * Inlined as a TypeScript constant to avoid JSON import complexity.
 */
const STRADE_BIANCHE_RAW: RawRaceBlueprint = {
  race_name: "Strade Bianche",
  edition: 2026,
  total_race_time_est_h: 4.75,
  notes: "Indicative WorldTour-level configuration based on 2026 route description.",

  sectors: [
    {
      id: 1,
      name: "Start to pre-Montalcino",
      relative_duration_fraction: 0.20,
      events: [
        {
          name: "neutral_start",
          type: "event",
          description: "Neutralised roll-out from Siena towards first gravel.",
          duration_min: 10,
          intensity_model: {
            type: "IF_ramp",
            start_IF: 0.6,
            end_IF: 0.8,
          },
        },
      ],
      climbs: [
        {
          name: "early_rollers",
          surface: "mixed_paved_gravel",
          count: 4,
          duration_range_min: [1, 3],
          typical_IF: 0.95,
          typical_xssr: 90,
          approx_time_gaps_to_next_feature_min: [5, 10],
        },
      ],
      gravel_sections: [
        {
          name: "Vidritta + Bagnaia + Radi block",
          count: 3,
          description: "First three sterrati; flat to rolling, used mainly for positioning.",
          duration_range_min: [3, 7],
          typical_IF: 0.90,
          typical_xssr: 80,
          approx_time_gaps_to_next_feature_min: [3, 8],
        },
      ],
    },
    {
      id: 2,
      name: "Montalcino climb and transition",
      relative_duration_fraction: 0.15,
      climbs: [
        {
          name: "Montalcino_climb",
          surface: "paved",
          count: 1,
          duration_range_min: [10, 14],
          typical_IF: 0.97,
          typical_xssr: 105,
          approx_time_gaps_to_next_feature_min: [8, 12],
        },
      ],
      gravel_sections: [],
    },
    {
      id: 3,
      name: "Torrenieri double gravel",
      relative_duration_fraction: 0.18,
      climbs: [
        {
          name: "Torrenieri_rollers",
          surface: "gravel",
          count: 6,
          duration_range_min: [0.3, 1.0],
          typical_IF: 1.05,
          typical_xssr: 110,
          approx_time_gaps_to_next_feature_min: [1, 3],
        },
      ],
      gravel_sections: [
        {
          name: "Torrenieri_11_9km",
          surface: "gravel",
          count: 1,
          duration_range_min: [18, 22],
          typical_IF: 0.95,
          typical_xssr: 100,
          approx_time_gaps_to_next_feature_min: [1, 2],
        },
        {
          name: "Torrenieri_8km",
          surface: "gravel",
          count: 1,
          duration_range_min: [13, 17],
          typical_IF: 0.95,
          typical_xssr: 100,
          approx_time_gaps_to_next_feature_min: [10, 15],
        },
      ],
    },
    {
      id: 4,
      name: "San Martino in Grania",
      relative_duration_fraction: 0.12,
      climbs: [
        {
          name: "San_Martino_punches",
          surface: "gravel",
          count: 5,
          duration_range_min: [0.25, 0.75],
          typical_IF: 1.15,
          typical_xssr: 115,
          approx_time_gaps_to_next_feature_min: [1, 2],
        },
      ],
      gravel_sections: [
        {
          name: "San_Martino_in_Grania_9_5km",
          surface: "gravel",
          count: 1,
          duration_range_min: [15, 18],
          typical_IF: 1.00,
          typical_xssr: 110,
          approx_time_gaps_to_next_feature_min: [8, 12],
        },
      ],
    },
    {
      id: 5,
      name: "Monte Sante Marie",
      relative_duration_fraction: 0.16,
      climbs: [
        {
          name: "Monte_Sante_Marie_ramps",
          surface: "gravel",
          count: 8,
          duration_range_min: [0.33, 0.67],
          typical_IF: 1.20,
          typical_xssr: 120,
          approx_time_gaps_to_next_feature_min: [1, 2],
        },
      ],
      gravel_sections: [
        {
          name: "Monte_Sante_Marie_11_5km",
          surface: "gravel",
          count: 1,
          duration_range_min: [20, 25],
          typical_IF: 1.03,
          typical_xssr: 115,
          approx_time_gaps_to_next_feature_min: [12, 15],
        },
      ],
    },
    {
      id: 6,
      name: "Monteaperti and approach",
      relative_duration_fraction: 0.07,
      climbs: [
        {
          name: "Monteaperti_ramp",
          surface: "gravel",
          count: 1,
          duration_range_min: [1, 2],
          typical_IF: 1.15,
          typical_xssr: 115,
          approx_time_gaps_to_next_feature_min: [3, 5],
        },
        {
          name: "post_Monteaperti_600m_ramp",
          surface: "paved",
          count: 1,
          duration_range_min: [1, 2],
          typical_IF: 1.20,
          typical_xssr: 120,
          approx_time_gaps_to_next_feature_min: [8, 10],
        },
      ],
      gravel_sections: [
        {
          name: "Monteaperti_0_6km",
          surface: "gravel",
          count: 1,
          duration_range_min: [1, 2],
          typical_IF: 1.10,
          typical_xssr: 110,
          approx_time_gaps_to_next_feature_min: [3, 5],
        },
      ],
    },
    {
      id: 7,
      name: "First Pinzuto–Tolfe circuit",
      relative_duration_fraction: 0.10,
      climbs: [
        {
          name: "Colle_Pinzuto_first",
          surface: "gravel",
          count: 1,
          duration_range_min: [5, 7],
          typical_IF: 1.10,
          typical_xssr: 120,
          approx_time_gaps_to_next_feature_min: [4, 6],
        },
        {
          name: "Le_Tolfe_first",
          surface: "gravel",
          count: 1,
          duration_range_min: [3, 4],
          typical_IF: 1.20,
          typical_xssr: 130,
          approx_time_gaps_to_next_feature_min: [8, 10],
        },
      ],
      gravel_sections: [
        {
          name: "Colle_Pinzuto_2_4km_first",
          surface: "gravel",
          count: 1,
          duration_range_min: [5, 7],
          typical_IF: 1.10,
          typical_xssr: 120,
          approx_time_gaps_to_next_feature_min: [4, 6],
        },
        {
          name: "Le_Tolfe_1_1km_first",
          surface: "gravel",
          count: 1,
          duration_range_min: [3, 4],
          typical_IF: 1.20,
          typical_xssr: 130,
          approx_time_gaps_to_next_feature_min: [8, 10],
        },
      ],
    },
    {
      id: 8,
      name: "Strada del Castagno and Montechiaro",
      relative_duration_fraction: 0.07,
      climbs: [
        {
          name: "Strada_del_Castagno_ramp",
          surface: "gravel",
          count: 1,
          duration_range_min: [1, 2],
          typical_IF: 1.25,
          typical_xssr: 135,
          approx_time_gaps_to_next_feature_min: [3, 4],
        },
        {
          name: "Montechiaro_rises",
          surface: "gravel",
          count: 3,
          duration_range_min: [0.5, 1.5],
          typical_IF: 1.05,
          typical_xssr: 115,
          approx_time_gaps_to_next_feature_min: [2, 4],
        },
      ],
      gravel_sections: [
        {
          name: "Strada_del_Castagno_0_7km",
          surface: "gravel",
          count: 1,
          duration_range_min: [1, 2],
          typical_IF: 1.20,
          typical_xssr: 130,
          approx_time_gaps_to_next_feature_min: [3, 4],
        },
        {
          name: "Montechiaro_3_3km",
          surface: "gravel",
          count: 1,
          duration_range_min: [6, 9],
          typical_IF: 1.00,
          typical_xssr: 110,
          approx_time_gaps_to_next_feature_min: [5, 8],
        },
      ],
    },
    {
      id: 9,
      name: "Second Pinzuto–Tolfe circuit",
      relative_duration_fraction: 0.08,
      climbs: [
        {
          name: "Colle_Pinzuto_second",
          surface: "gravel",
          count: 1,
          duration_range_min: [5, 7],
          typical_IF: 1.15,
          typical_xssr: 125,
          approx_time_gaps_to_next_feature_min: [4, 6],
        },
        {
          name: "Le_Tolfe_second",
          surface: "gravel",
          count: 1,
          duration_range_min: [3, 4],
          typical_IF: 1.25,
          typical_xssr: 135,
          approx_time_gaps_to_next_feature_min: [10, 12],
        },
      ],
      gravel_sections: [
        {
          name: "Colle_Pinzuto_2_4km_second",
          surface: "gravel",
          count: 1,
          duration_range_min: [5, 7],
          typical_IF: 1.15,
          typical_xssr: 125,
          approx_time_gaps_to_next_feature_min: [4, 6],
        },
        {
          name: "Le_Tolfe_1_1km_second",
          surface: "gravel",
          count: 1,
          duration_range_min: [3, 4],
          typical_IF: 1.25,
          typical_xssr: 135,
          approx_time_gaps_to_next_feature_min: [10, 12],
        },
      ],
    },
    {
      id: 10,
      name: "Run-in and Via Santa Caterina",
      relative_duration_fraction: 0.07,
      climbs: [
        {
          name: "Via_Santa_Caterina",
          surface: "paved_cobbled",
          count: 1,
          duration_range_min: [0.75, 1.25],
          typical_IF: 1.80,
          typical_xssr: 160,
          approx_time_gaps_to_next_feature_min: [0, 0],
        },
      ],
      gravel_sections: [],
    },
  ],
};

/**
 * Pre-built Strade Bianche RaceConfig, ready for the Architect pipeline.
 */
export const STRADE_BIANCHE_CONFIG: RaceConfig = convertRawToRaceConfig(STRADE_BIANCHE_RAW);
