import { describe, it, expect } from "vitest";
import type {
  FitnessSignature,
  RaceBlueprint,
  DifficultyOverlay,
  CourseSkeleton,
} from "../types/index.js";
import { buildCourseSkeleton } from "./build-skeleton.js";
import { calculateClimbCount, selectTerrainEvents } from "./terrain-selector.js";
import { sequenceEvents, inferDipTiming } from "./sequencer.js";
import { applyIntensityHints } from "./intensity-hints.js";
import { setRecoveryRequirements } from "./recovery-requirements.js";
import { calculateSectorXSSTargets, calculateFocusPower } from "./xss-targets.js";
import { validateSkeleton, validateSkeletonWithSummary } from "./validate-skeleton.js";
import { SeededRng } from "./rng.js";
import { scaleTimeline } from "./scale-timeline.js";
import type { ScaledTimelineItem } from "./scale-timeline.js";
import { getRaceConfig } from "../blueprints/registry.js";
import { TOUR_OF_FLANDERS_CONFIG } from "../blueprints/tour-of-flanders-config.js";

// ─── Test Fixtures ──────────────────────────────────────────────────────────

const athlete: FitnessSignature = { PP: 1024, HIE: 25000, CP: 305 };

const tourOfFlanders: RaceBlueprint = {
  race_metadata: {
    id: "tour-of-flanders",
    name: "Tour of Flanders",
    race_type: "cobbled-classic",
    character: "Cobbled classic with sawtooth MPA pattern",
    blueprint_version: "1.0.0",
  },
  terrain_library: {
    climbs: [
      {
        id: "oude-kwaremont",
        name: "Oude Kwaremont",
        gradient_range_percent: [3.0, 5.0],
        duration_range_seconds: [240, 360],
        surface: "mixed",
        character: "grinder",
      },
      {
        id: "paterberg",
        name: "Paterberg",
        gradient_range_percent: [11.0, 15.0],
        duration_range_seconds: [45, 75],
        surface: "cobbles",
        character: "explosive",
      },
      {
        id: "koppenberg",
        name: "Koppenberg",
        gradient_range_percent: [10.0, 13.0],
        duration_range_seconds: [90, 120],
        surface: "cobbles",
        character: "grinder",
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
    },
    {
      id: 3,
      name: "Race Ignites",
      duration_fraction: 0.19,
      mpa_pattern: {
        dip_count: 5,
        pattern_character: "sawtooth",
        recovery_between_dips: "minimal",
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
    },
  ],
};

const difficultyL2: DifficultyOverlay = {
  level: "L2",
  target_ds: [90, 110],
  focus_durations_by_sector: {
    sector_1: 1200, // 20 min — neutral
    sector_2: 480,  // 8 min — transition
    sector_3: 300,  // 5 min — race ignites
    sector_4: 600,  // 10 min — diesel
    sector_5: 180,  // 3 min — finale
  },
  mpa_floor: { f_factor: 0.5 },
  recovery_intensity: { if_range: [0.60, 0.70] },
  climb_intensity: {
    punchy_if_range: [0.95, 1.05],
    sustained_if_range: [0.85, 0.95],
    max_if_allowed: 1.15,
  },
  recovery_settings: {
    min_recovery_time_s: 90,
    min_mpa_recovery_pct: 75,
  },
};

const difficultyL1: DifficultyOverlay = {
  level: "L1",
  target_ds: [65, 90],
  focus_durations_by_sector: {
    sector_1: 1800,
    sector_2: 900,
    sector_3: 600,
    sector_4: 900,
    sector_5: 300,
  },
  mpa_floor: { f_factor: 0.6 },
  recovery_intensity: { if_range: [0.50, 0.60] },
  climb_intensity: {
    punchy_if_range: [0.85, 0.95],
    sustained_if_range: [0.75, 0.85],
    max_if_allowed: 1.00,
  },
  recovery_settings: {
    min_recovery_time_s: 120,
    min_mpa_recovery_pct: 80,
  },
};

const difficultyL3: DifficultyOverlay = {
  level: "L3",
  target_ds: [110, 130],
  focus_durations_by_sector: {
    sector_1: 900,
    sector_2: 360,
    sector_3: 180,
    sector_4: 420,
    sector_5: 120,
  },
  mpa_floor: { f_factor: 0.4 },
  recovery_intensity: { if_range: [0.70, 0.80] },
  climb_intensity: {
    punchy_if_range: [1.05, 1.20],
    sustained_if_range: [0.95, 1.10],
    max_if_allowed: 1.30,
  },
  recovery_settings: {
    min_recovery_time_s: 60,
    min_mpa_recovery_pct: 65,
  },
};

// ─── SeededRng ──────────────────────────────────────────────────────────────

describe("SeededRng", () => {
  it("produces deterministic results with same seed", () => {
    const a = new SeededRng(42);
    const b = new SeededRng(42);
    for (let i = 0; i < 20; i++) {
      expect(a.next()).toBe(b.next());
    }
  });

  it("produces different results with different seeds", () => {
    const a = new SeededRng(1);
    const b = new SeededRng(2);
    // Very unlikely to match
    expect(a.next()).not.toBe(b.next());
  });

  it("shuffle is deterministic", () => {
    const items = ["a", "b", "c", "d", "e"];
    const r1 = new SeededRng(99).shuffle(items);
    const r2 = new SeededRng(99).shuffle(items);
    expect(r1).toEqual(r2);
  });
});

// ─── calculateClimbCount ────────────────────────────────────────────────────

describe("calculateClimbCount", () => {
  it("returns min for very short sectors", () => {
    expect(calculateClimbCount([3, 5], 5)).toBe(3);
  });

  it("returns max for very long sectors", () => {
    expect(calculateClimbCount([3, 5], 50)).toBe(5);
  });

  it("returns mid-range for typical sectors", () => {
    const count = calculateClimbCount([3, 5], 20);
    expect(count).toBeGreaterThanOrEqual(3);
    expect(count).toBeLessThanOrEqual(5);
  });
});

// ─── Terrain Selector ───────────────────────────────────────────────────────

describe("selectTerrainEvents", () => {
  it("selects events based on dip_count", () => {
    const rng = new SeededRng(42);
    const sector = tourOfFlanders.sectors[2]!; // dip_count: 5
    const events = selectTerrainEvents(
      tourOfFlanders.terrain_library,
      sector,
      1026, // ~17 minutes
      rng,
    );
    // With only 3 climbs in library, max is 3
    expect(events.length).toBeGreaterThan(0);
    expect(events.length).toBeLessThanOrEqual(3);
  });

  it("assigns correct event_type and terrain_event_id", () => {
    const rng = new SeededRng(42);
    const sector = tourOfFlanders.sectors[0]!;
    const events = selectTerrainEvents(
      tourOfFlanders.terrain_library,
      sector,
      1890,
      rng,
    );
    for (const event of events) {
      expect(event.event_type).toBe("climb");
      expect(event.terrain_event_id).toBeTruthy();
      expect(event.event_id).toMatch(/^climb_\d+_/);
    }
  });

  it("is deterministic with same seed", () => {
    const sector = tourOfFlanders.sectors[0]!;
    const a = selectTerrainEvents(
      tourOfFlanders.terrain_library,
      sector,
      1890,
      new SeededRng(77),
    );
    const b = selectTerrainEvents(
      tourOfFlanders.terrain_library,
      sector,
      1890,
      new SeededRng(77),
    );
    expect(a.map((e) => e.terrain_event_id)).toEqual(
      b.map((e) => e.terrain_event_id),
    );
  });
});

// ─── Sequencer ──────────────────────────────────────────────────────────────

describe("sequenceEvents", () => {
  it("assigns monotonically increasing position hints (distributed-evenly)", () => {
    const rng = new SeededRng(42);
    const sector = tourOfFlanders.sectors[2]!;
    const events = selectTerrainEvents(
      tourOfFlanders.terrain_library,
      sector,
      1026,
      rng,
    );
    const sequenced = sequenceEvents(events, "distributed-evenly", 1026);

    for (let i = 0; i < sequenced.length - 1; i++) {
      expect(sequenced[i]!.position_hint_fraction).toBeLessThan(
        sequenced[i + 1]!.position_hint_fraction,
      );
    }
  });

  it("keeps hints within [0.05, 0.95]", () => {
    const rng = new SeededRng(42);
    const events = selectTerrainEvents(
      tourOfFlanders.terrain_library,
      tourOfFlanders.sectors[0]!,
      1890,
      rng,
    );
    for (const strategy of [
      "distributed-evenly",
      "front-loaded",
      "back-loaded",
      "clustered",
    ] as const) {
      const result = sequenceEvents(events, strategy, 1890);
      for (const e of result) {
        expect(e.position_hint_fraction).toBeGreaterThanOrEqual(0.05);
        expect(e.position_hint_fraction).toBeLessThanOrEqual(0.95);
      }
    }
  });

  it("front-loaded clusters events earlier than back-loaded", () => {
    const rng = new SeededRng(42);
    const events = selectTerrainEvents(
      tourOfFlanders.terrain_library,
      tourOfFlanders.sectors[0]!,
      1890,
      rng,
    );
    const front = sequenceEvents(events, "front-loaded", 1890);
    const back = sequenceEvents(events, "back-loaded", 1890);

    const avgFront =
      front.reduce((s, e) => s + e.position_hint_fraction, 0) / front.length;
    const avgBack =
      back.reduce((s, e) => s + e.position_hint_fraction, 0) / back.length;

    expect(avgFront).toBeLessThan(avgBack);
  });
});

describe("inferDipTiming", () => {
  it("maps pattern_character to expected dip_timing", () => {
    expect(inferDipTiming("stochastic")).toBe("distributed-evenly");
    expect(inferDipTiming("progressive")).toBe("front-loaded");
    expect(inferDipTiming("sawtooth")).toBe("distributed-evenly");
    expect(inferDipTiming("sustained-drain")).toBe("back-loaded");
  });
});

// ─── Intensity Hints ────────────────────────────────────────────────────────

describe("applyIntensityHints", () => {
  it("applies punchy range to explosive character", () => {
    const events = [
      makeDummyEvent("explosive"),
    ];
    const result = applyIntensityHints(events, difficultyL2);
    expect(result[0]!.intensity_range[0]).toBe(0.95);
    expect(result[0]!.intensity_range[1]).toBe(1.05);
  });

  it("applies sustained range to grinder character", () => {
    const events = [makeDummyEvent("grinder")];
    const result = applyIntensityHints(events, difficultyL2);
    expect(result[0]!.intensity_range[0]).toBe(0.85);
    expect(result[0]!.intensity_range[1]).toBe(0.95);
  });

  it("L1 clamps max IF to 1.00", () => {
    const events = [makeDummyEvent("explosive")];
    const result = applyIntensityHints(events, difficultyL1);
    expect(result[0]!.intensity_range[1]).toBeLessThanOrEqual(1.00);
  });

  it("L3 allows higher IF", () => {
    const events = [makeDummyEvent("explosive")];
    const result = applyIntensityHints(events, difficultyL3);
    expect(result[0]!.intensity_range[1]).toBeGreaterThan(1.0);
  });

  it("mixed character averages punchy and sustained", () => {
    const events = [makeDummyEvent("mixed")];
    const result = applyIntensityHints(events, difficultyL2);
    const expectedMin = (0.95 + 0.85) / 2;
    const expectedMax = (1.05 + 0.95) / 2;
    expect(result[0]!.intensity_range[0]).toBeCloseTo(expectedMin, 5);
    expect(result[0]!.intensity_range[1]).toBeCloseTo(expectedMax, 5);
  });
});

// ─── Recovery Requirements ──────────────────────────────────────────────────

describe("setRecoveryRequirements", () => {
  const mpaFull = tourOfFlanders.sectors[0]!.mpa_pattern; // full recovery
  const mpaMinimal = tourOfFlanders.sectors[2]!.mpa_pattern; // minimal
  const mpaNone = tourOfFlanders.sectors[4]!.mpa_pattern; // none

  it("full recovery strategy sets 92.5% MPA target", () => {
    const events = [makeDummyEvent("grinder", [0.85, 0.95])];
    const result = setRecoveryRequirements(events, difficultyL2, mpaFull);
    expect(result[0]!.target_mpa_recovery_pct).toBe(92.5);
  });

  it("minimal strategy gets overridden by L1 safety minimum", () => {
    const events = [makeDummyEvent("grinder", [0.75, 0.85])];
    const result = setRecoveryRequirements(events, difficultyL1, mpaMinimal);
    // L1 min is 80%, minimal is 65% → 80% wins
    expect(result[0]!.target_mpa_recovery_pct).toBe(80);
    // L1 min recovery is 120s
    expect(result[0]!.min_recovery_s).toBeGreaterThanOrEqual(120);
  });

  it("none strategy sets null MPA target", () => {
    const events = [makeDummyEvent("explosive", [1.05, 1.20])];
    const result = setRecoveryRequirements(events, difficultyL3, mpaNone);
    expect(result[0]!.target_mpa_recovery_pct).toBeNull();
  });

  it("higher IF → longer min recovery time", () => {
    const lowIf = [makeDummyEvent("grinder", [0.75, 0.85])];
    const highIf = [makeDummyEvent("explosive", [1.00, 1.15])];

    const lowResult = setRecoveryRequirements(lowIf, difficultyL2, mpaFull);
    const highResult = setRecoveryRequirements(highIf, difficultyL2, mpaFull);

    expect(highResult[0]!.min_recovery_s).toBeGreaterThan(
      lowResult[0]!.min_recovery_s,
    );
  });

  it("respects difficulty minimum recovery time", () => {
    // L2 min is 90s
    const events = [makeDummyEvent("grinder", [0.85, 0.95])];
    const result = setRecoveryRequirements(events, difficultyL2, mpaFull);
    expect(result[0]!.min_recovery_s).toBeGreaterThanOrEqual(90);
  });
});

// ─── XSS Targets ────────────────────────────────────────────────────────────

describe("calculateSectorXSSTargets", () => {
  it("1 hour at CP focus → 100 XSS", () => {
    // Focus duration → CP means focus power should be ~CP.
    // Very long focus duration → P_f approaches CP.
    // Sector of 1h → should give ~100 XSS total.
    const targets = calculateSectorXSSTargets(3600, 3600, athlete);
    // Focus power at 1h is slightly above CP (~308W), so XSS is ~103.
    // The exact 100 XSS invariant only holds for constant power AT CP
    // (validated in physics tests). Focus-duration XSS targets are approximate.
    expect(targets.total).toBeGreaterThan(95);
    expect(targets.total).toBeLessThan(110);
    // Nearly all low XSS since focus power is close to CP
    expect(targets.low / targets.total).toBeGreaterThan(0.9);
    expect(targets.high).toBeLessThan(5);
    expect(targets.peak).toBeLessThan(1);
  });

  it("shorter focus → higher XSS rate", () => {
    // 3-min focus → high power → high XSS rate
    const short = calculateSectorXSSTargets(180, 600, athlete);
    const long = calculateSectorXSSTargets(1200, 600, athlete);
    expect(short.total).toBeGreaterThan(long.total);
  });

  it("XSS components sum to total", () => {
    const targets = calculateSectorXSSTargets(300, 1020, athlete);
    expect(targets.low + targets.high + targets.peak).toBeCloseTo(
      targets.total,
      5,
    );
  });

  it("produces non-negative components", () => {
    for (const focus of [120, 300, 600, 1200, 3600]) {
      const targets = calculateSectorXSSTargets(focus, 600, athlete);
      expect(targets.low).toBeGreaterThanOrEqual(0);
      expect(targets.high).toBeGreaterThanOrEqual(0);
      expect(targets.peak).toBeGreaterThanOrEqual(0);
      expect(targets.total).toBeGreaterThan(0);
    }
  });
});

describe("calculateFocusPower", () => {
  it("approaches PP for very short focus", () => {
    const power = calculateFocusPower(1, athlete);
    // 1 second focus → nearly PP
    expect(power).toBeGreaterThan(athlete.PP * 0.9);
  });

  it("approaches CP for very long focus", () => {
    const power = calculateFocusPower(36000, athlete);
    // 10 hour focus → very close to CP (within 1W)
    expect(Math.abs(power - athlete.CP)).toBeLessThan(1);
  });

  it("5 min focus gives power between CP and PP", () => {
    const power = calculateFocusPower(300, athlete);
    expect(power).toBeGreaterThan(athlete.CP);
    expect(power).toBeLessThan(athlete.PP);
  });
});

// ─── Skeleton Validator ─────────────────────────────────────────────────────

describe("validateSkeleton", () => {
  it("accepts a valid skeleton from buildCourseSkeleton", () => {
    const skeleton = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      90,
      athlete,
      { seed: 42 },
    );
    // Should not throw
    expect(() => validateSkeleton(skeleton)).not.toThrow();
  });

  it("rejects skeleton with invalid athlete", () => {
    const skeleton = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      90,
      athlete,
      { seed: 42, skipValidation: true },
    );
    skeleton.athlete = { PP: 0, HIE: 0, CP: 0 };
    expect(() => validateSkeleton(skeleton)).toThrow(/Invalid athlete/);
  });

  it("rejects skeleton with duplicate event IDs", () => {
    const skeleton = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      90,
      athlete,
      { seed: 42, skipValidation: true },
    );
    // Force a duplicate
    if (skeleton.sectors.length >= 2) {
      const firstEvent = skeleton.sectors[0]!.course_events[0];
      if (firstEvent && skeleton.sectors[1]!.course_events[0]) {
        skeleton.sectors[1]!.course_events[0].event_id = firstEvent.event_id;
      }
    }
    expect(() => validateSkeleton(skeleton)).toThrow(/Duplicate event IDs/);
  });

  it("validateSkeletonWithSummary returns summary on valid skeleton", () => {
    const skeleton = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      90,
      athlete,
      { seed: 42 },
    );
    const summary = validateSkeletonWithSummary(skeleton);
    expect(summary.valid).toBe(true);
    expect(summary.total_sectors).toBe(5);
    expect(summary.total_events).toBeGreaterThan(0);
    expect(summary.total_duration_s).toBe(5400);
    expect(summary.total_xss_target).toBeGreaterThan(0);
  });
});

// ─── Full Integration: buildCourseSkeleton ──────────────────────────────────

describe("buildCourseSkeleton", () => {
  it("produces valid skeleton for 90-min L2 Tour of Flanders", () => {
    const skeleton = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      90,
      athlete,
      { seed: 42 },
    );

    expect(skeleton.workout_duration_s).toBe(5400);
    expect(skeleton.sectors).toHaveLength(5);
    expect(skeleton.athlete).toEqual(athlete);

    // Every sector has events
    for (const sector of skeleton.sectors) {
      expect(sector.course_events.length).toBeGreaterThan(0);
      expect(sector.xss_targets.total).toBeGreaterThan(0);
    }
  });

  it("sector duration fractions sum to 1.0", () => {
    const skeleton = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      60,
      athlete,
      { seed: 42 },
    );
    const totalFraction = skeleton.sectors.reduce(
      (s, sec) => s + sec.duration_fraction,
      0,
    );
    expect(totalFraction).toBeCloseTo(1.0, 5);
  });

  it("sector durations sum to workout duration", () => {
    const skeleton = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      90,
      athlete,
      { seed: 42 },
    );
    const totalDuration = skeleton.sectors.reduce(
      (s, sec) => s + sec.duration_target_s,
      0,
    );
    expect(totalDuration).toBeCloseTo(5400, 0);
  });

  it("all events have valid intensity ranges", () => {
    const skeleton = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      90,
      athlete,
      { seed: 42 },
    );

    for (const sector of skeleton.sectors) {
      for (const event of sector.course_events) {
        const [ifMin, ifMax] = event.intensity_range;
        expect(ifMin).toBeGreaterThan(0);
        expect(ifMax).toBeGreaterThanOrEqual(ifMin);
        expect(ifMax).toBeLessThanOrEqual(
          difficultyL2.climb_intensity.max_if_allowed + 0.001,
        );
      }
    }
  });

  it("all events have valid recovery requirements", () => {
    const skeleton = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      90,
      athlete,
      { seed: 42 },
    );

    for (const sector of skeleton.sectors) {
      for (const event of sector.course_events) {
        expect(event.min_recovery_s).toBeGreaterThanOrEqual(0);
        if (event.target_mpa_recovery_pct !== null) {
          expect(event.target_mpa_recovery_pct).toBeGreaterThanOrEqual(50);
          expect(event.target_mpa_recovery_pct).toBeLessThanOrEqual(100);
        }
      }
    }
  });

  it("position hints are monotonically increasing within each sector", () => {
    const skeleton = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      90,
      athlete,
      { seed: 42 },
    );

    for (const sector of skeleton.sectors) {
      const sorted = [...sector.course_events].sort(
        (a, b) => a.position_in_sector - b.position_in_sector,
      );
      for (let i = 0; i < sorted.length - 1; i++) {
        expect(sorted[i]!.position_hint_fraction).toBeLessThan(
          sorted[i + 1]!.position_hint_fraction,
        );
      }
    }
  });

  it("is deterministic with same seed", () => {
    const a = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      90,
      athlete,
      { seed: 123 },
    );
    const b = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      90,
      athlete,
      { seed: 123 },
    );
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("produces different results with different seeds", () => {
    const a = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      90,
      athlete,
      { seed: 1 },
    );
    const b = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      90,
      athlete,
      { seed: 2 },
    );
    // Event selections may differ
    const aIds = a.sectors.flatMap((s) =>
      s.course_events.map((e) => e.terrain_event_id),
    );
    const bIds = b.sectors.flatMap((s) =>
      s.course_events.map((e) => e.terrain_event_id),
    );
    // With only 3 climbs, some overlap is expected, but ordering should differ
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });

  it("works at all difficulty levels", () => {
    for (const diff of [difficultyL1, difficultyL2, difficultyL3]) {
      const skeleton = buildCourseSkeleton(
        tourOfFlanders,
        diff,
        90,
        athlete,
        { seed: 42 },
      );
      expect(() => validateSkeleton(skeleton)).not.toThrow();
    }
  });

  it("works at different durations (60, 90, 120 min)", () => {
    for (const duration of [60, 90, 120]) {
      const skeleton = buildCourseSkeleton(
        tourOfFlanders,
        difficultyL2,
        duration,
        athlete,
        { seed: 42 },
      );
      expect(skeleton.workout_duration_s).toBe(duration * 60);
      expect(() => validateSkeleton(skeleton)).not.toThrow();
    }
  });

  it("L1 events never exceed IF 1.00", () => {
    const skeleton = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL1,
      90,
      athlete,
      { seed: 42 },
    );
    for (const sector of skeleton.sectors) {
      for (const event of sector.course_events) {
        expect(event.intensity_range[1]).toBeLessThanOrEqual(1.00 + 0.001);
      }
    }
  });

  it("sector XSS targets scale with duration", () => {
    const short = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      60,
      athlete,
      { seed: 42 },
    );
    const long = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL2,
      120,
      athlete,
      { seed: 42 },
    );
    const shortTotal = short.sectors.reduce(
      (s, sec) => s + sec.xss_targets.total,
      0,
    );
    const longTotal = long.sectors.reduce(
      (s, sec) => s + sec.xss_targets.total,
      0,
    );
    expect(longTotal).toBeGreaterThan(shortTotal);
  });

  it("finale sector (none recovery) has null target_mpa_recovery_pct", () => {
    const skeleton = buildCourseSkeleton(
      tourOfFlanders,
      difficultyL3,
      90,
      athlete,
      { seed: 42 },
    );
    // Sector 5 (finale) has recovery_between_dips: "none"
    const finale = skeleton.sectors.find((s) => s.sector_id === 5)!;
    for (const event of finale.course_events) {
      expect(event.target_mpa_recovery_pct).toBeNull();
    }
  });
});

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeDummyEvent(
  character: string,
  intensityRange?: [number, number],
): import("../types/index.js").CourseEvent {
  return {
    event_id: `test_${character}`,
    event_type: "climb",
    terrain_event_id: "test",
    gradient_pct: 5,
    duration_range_s: [60, 120],
    character: character as import("../types/index.js").ClimbCharacter,
    position_in_sector: 0,
    position_hint_fraction: 0.5,
    intensity_range: intensityRange ?? [0.85, 0.95],
    min_recovery_s: 0,
    target_mpa_recovery_pct: null,
  };
}

// ─── Feature Budgeting Tests ────────────────────────────────────────────────

describe("Feature Budgeting (scaleTimeline with minGapMin)", () => {
  const config = TOUR_OF_FLANDERS_CONFIG;

  /** Count non-gap, non-event items in the timeline */
  function countObstacles(timeline: ScaledTimelineItem[]): number {
    return timeline.filter(
      (item) => item.type === "climb" || item.type === "cobble" || item.type === "gravel",
    ).length;
  }

  /** Count obstacles per sector */
  function obstaclesBySector(timeline: ScaledTimelineItem[]): Map<number, number> {
    const map = new Map<number, number>();
    for (const item of timeline) {
      if (item.type === "climb" || item.type === "cobble" || item.type === "gravel") {
        map.set(item.sector_id!, (map.get(item.sector_id!) ?? 0) + 1);
      }
    }
    return map;
  }

  it("keeps all 22 features at 120 min (budget sufficient)", () => {
    const rng = new SeededRng(42);
    const minGapMin = 1.5; // L2 recovery
    const timeline = scaleTimeline(config, 120, 0.75, rng, minGapMin);
    expect(countObstacles(timeline)).toBe(22);
  });

  it("reduces features for 60-min workout", () => {
    const rng = new SeededRng(42);
    const minGapMin = 1.5; // L2 recovery
    const timeline = scaleTimeline(config, 60, 0.75, rng, minGapMin);
    const count = countObstacles(timeline);
    // Should be substantially fewer than 22 but at least 6 (one per sector)
    expect(count).toBeGreaterThanOrEqual(6);
    expect(count).toBeLessThan(22);
  });

  it("keeps at least 1 feature per sector that originally has features", () => {
    const rng = new SeededRng(42);
    const minGapMin = 2.0; // L1 recovery (strictest)
    // Even at a very short duration, every sector should have at least 1 feature
    const timeline = scaleTimeline(config, 30, 0.75, rng, minGapMin);
    const bySector = obstaclesBySector(timeline);

    // Tour of Flanders has features in sectors 1-6
    for (let sectorId = 1; sectorId <= 6; sectorId++) {
      expect(bySector.get(sectorId) ?? 0).toBeGreaterThanOrEqual(1);
    }
  });

  it("prioritizes higher IF obstacles (Koppenberg always kept)", () => {
    const rng = new SeededRng(42);
    const minGapMin = 1.5;
    const timeline = scaleTimeline(config, 60, 0.75, rng, minGapMin);
    const obstacleNames = timeline
      .filter((item) => item.type === "climb" || item.type === "cobble" || item.type === "gravel")
      .map((item) => item.name);

    // Koppenberg has the highest IF in sector 5 — should always be kept
    expect(obstacleNames).toContain("Koppenberg");
  });

  it("without minGapMin, keeps all obstacles (backward compat)", () => {
    const rng = new SeededRng(42);
    // No minGapMin → no feature selection
    const timeline = scaleTimeline(config, 60, 0.75, rng);
    expect(countObstacles(timeline)).toBe(22);
  });

  it("more features at 90 min than at 60 min", () => {
    const minGapMin = 1.5;
    const timeline60 = scaleTimeline(config, 60, 0.75, new SeededRng(42), minGapMin);
    const timeline90 = scaleTimeline(config, 90, 0.75, new SeededRng(42), minGapMin);
    expect(countObstacles(timeline90)).toBeGreaterThan(countObstacles(timeline60));
  });

  it("timeline total duration matches target after feature selection", () => {
    const rng = new SeededRng(42);
    const minGapMin = 1.5;
    const timeline = scaleTimeline(config, 60, 0.75, rng, minGapMin);
    const lastItem = timeline[timeline.length - 1]!;
    // Total duration should be close to target (within 1% or 1 min)
    expect(lastItem.end_time_min).toBeCloseTo(60, 0);
  });

  it("no back-to-back obstacles (gaps > 0 between efforts) at 60 min", () => {
    const rng = new SeededRng(42);
    const minGapMin = 1.5;
    const timeline = scaleTimeline(config, 60, 0.75, rng, minGapMin);

    // Check that no two consecutive obstacles have zero gap between them
    for (let i = 0; i < timeline.length - 1; i++) {
      const current = timeline[i]!;
      const next = timeline[i + 1]!;
      const currentIsObstacle = current.type === "climb" || current.type === "cobble" || current.type === "gravel";
      const nextIsObstacle = next.type === "climb" || next.type === "cobble" || next.type === "gravel";

      if (currentIsObstacle && nextIsObstacle) {
        // This would mean back-to-back obstacles with no gap item between them
        // Should not happen — there should always be a gap item between obstacles
        expect(true).toBe(false); // fail: back-to-back obstacles detected
      }
    }
  });
});

describe("Injected micro-event IDs", () => {
  it("are unique for long workouts across seeds and difficulty levels", () => {
    const config = getRaceConfig("paris-roubaix")!;
    for (const overlay of [difficultyL2, difficultyL1, difficultyL3]) {
      for (let seed = 1; seed <= 50; seed++) {
        const skeleton = buildCourseSkeleton(config, overlay, 180, athlete, {
          seed,
          skipValidation: true,
        });
        const ids = skeleton.sectors.flatMap((s) => s.course_events.map((e) => e.event_id));
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
  });
});
