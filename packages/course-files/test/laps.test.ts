import { describe, expect, it } from "vitest";
import { getRawBlueprint, validateRawBlueprint } from "@wattlap/core";
import type { DifficultyOverlay } from "@wattlap/core";
import { generateLapWorkout, parseCourse, planLaps, writeOutLaps } from "../src/index.js";
import type { LapFeature, RaceCourse } from "../src/index.js";

const athlete = { PP: 1050, HIE: 22000, CP: 300 };

/** The web app's settings */
const difficulty = (level: "L1" | "L2" | "L3"): DifficultyOverlay => {
  const [f, recovery, sustained, punchy, rest, back] = {
    L1: [0.5, [0.5, 0.6], [0.75, 0.85], [0.85, 0.95], 120, 80],
    L2: [0.4, [0.6, 0.7], [0.85, 0.95], [0.95, 1.05], 90, 75],
    L3: [0.3, [0.7, 0.8], [0.95, 1.1], [1.05, 1.2], 60, 65],
  }[level] as [number, [number, number], [number, number], [number, number], number, number];
  return {
    level,
    target_ds: [90, 110],
    focus_durations_by_sector: {},
    mpa_floor: { f_factor: f },
    recovery_intensity: { if_range: recovery },
    climb_intensity: { sustained_if_range: sustained, punchy_if_range: punchy, max_if_allowed: 2.5 },
    recovery_settings: { min_recovery_time_s: rest, min_mpa_recovery_pct: back },
  };
};

const climb = (name: string, km: number, minutes: [number, number], gap: number, notes?: string[]): LapFeature => ({
  id: name,
  name,
  feature_type: "short_climb",
  km_in_race: km,
  length_km: 0.8,
  duration_range_min: minutes,
  typical_IF: 1,
  peak_IF: 1.2,
  typical_xssr: 100,
  gap_to_next_min: gap,
  tactical_note: "Steady.",
  lap_notes: notes,
});

const race = (minutes: number, features: LapFeature[], neutral = true): RaceCourse => ({
  course_type: "race",
  is_lap: true,
  race_name: "Test lap",
  total_distance_km: 10,
  winner_time_min: minutes,
  lap_messages: ["Easy.", "Harder.", "Last one."],
  difficulty_levels: {
    profiles: Object.fromEntries(
      (["endurance", "race_prep", "full_gas"] as const).map((p, i) => [
        p,
        { sectors: [1800, 900, 600].map((s, q) => ({ sector_id: q + 1, focus_seconds: s / (i + 1) })) },
      ]),
    ),
  },
  sectors: [
    {
      id: 1,
      name: "Lap",
      race_proportion: 1,
      features: [
        ...(neutral ? [{ name: "Neutral Start", feature_type: "neutral_start", duration_range_min: [10, 10] as [number, number] }] : []),
        ...features,
      ],
    },
  ],
});
const hilly = () => race(18, [climb("Hill", 1, [4, 4.5], 5, ["First time.", "Again.", "Last time."]), climb("Wall", 6, [1, 1.3], 4)]);

describe("planLaps", () => {
  it("fills the workout with whole laps, after the neutral start", () => {
    for (const minutes of [60, 75, 90, 120, 180]) {
      const plan = planLaps(hilly(), minutes)!;
      expect(10 + plan.laps * plan.lapMin).toBeCloseTo(minutes);
      expect(plan.lapMin / 18).toBeGreaterThan(0.85);
      expect(plan.lapMin / 18).toBeLessThan(1.4);
    }
    expect(planLaps(hilly(), 90)!.laps).toBe(4);
  });

  it("leaves other races to the Architect", () => {
    expect(planLaps(getRawBlueprint("tour-of-flanders"), 90)).toBeUndefined();
    expect(planLaps({ ...hilly(), is_lap: false }, 90)).toBeUndefined();
    expect(planLaps({ ...hilly(), winner_time_min: 60 }, 90)).toBeUndefined();
    expect(planLaps({ ...hilly(), winner_time_min: 59 }, 90)?.laps).toBe(1);
  });
});

describe("writeOutLaps", () => {
  it("puts every feature in every lap, in order", () => {
    const course = hilly();
    const before = structuredClone(course);
    const out = writeOutLaps(course, { laps: 3, lapMin: 18 });
    expect(course).toEqual(before);
    expect(validateRawBlueprint(out).errors).toEqual([]);
    const features = out.sectors.flatMap((s) => s.features!);
    expect(features.map((f) => f.name)).toEqual([
      "Neutral Start", "Hill — Lap 1", "Wall — Lap 1", "Hill — Lap 2", "Wall — Lap 2", "Hill — Last lap", "Wall — Last lap",
    ]);
    expect(features.map((f) => f.km_in_race)).toEqual([undefined, 1, 6, 11, 16, 21, 26]);
    expect(features.filter((f) => f.name.startsWith("Hill")).map((f) => f.tactical_note)).toEqual(["First time.", "Again.", "Last time."]);
    expect(out.sectors.map((s) => s.ds_message)).toEqual(["Easy.", "Harder.", "Last one."]);
    expect(features[5]!.typical_IF).toBeGreaterThan(features[1]!.typical_IF!);
  });

  it("shares sectors when there are many laps", () => {
    const out = writeOutLaps(race(4, [climb("Kick", 1, [0.8, 1], 3)]), { laps: 30, lapMin: 4 });
    expect(out.sectors.length).toBe(9);
    const names = out.sectors.flatMap((s) => s.features!).map((f) => f.name);
    expect(new Set(names).size).toBe(31);
  });
});

describe("generateLapWorkout", () => {
  const run = (course: RaceCourse, minutes: number, level: "L1" | "L2" | "L3", seed: number) => {
    const { result, skeleton } = generateLapWorkout(course, planLaps(course, minutes)!, difficulty(level), athlete, seed);
    const placed = new Set(result.timeline.events.map((e) => e.event_id));
    const planned = skeleton.sectors.flatMap((s) => s.course_events).filter((e) => !e.is_injected);
    return {
      missing: planned.filter((e) => !placed.has(e.event_id)).map((e) => e.event_id),
      climbs: planned.filter((e) => e.event_type === "climb").length,
      minutes: result.timeline.events.reduce((sum, e) => sum + e.power_profile.length, 0) / 60,
    };
  };

  it.each([60, 75, 90, 120, 180])("rides every feature of every lap in %i minutes", (minutes) => {
    for (const level of ["L1", "L2", "L3"] as const) {
      for (const seed of [1, 2, 3]) {
        const w = run(hilly(), minutes, level, seed);
        expect(w.missing).toEqual([]);
        expect(w.climbs).toBe(2 * planLaps(hilly(), minutes)!.laps);
        expect(Math.abs(w.minutes / minutes - 1)).toBeLessThan(0.08);
      }
    }
  });

  it("handles a very short lap and one just under the hour", () => {
    expect(run(race(4, [climb("Kick", 1, [0.8, 1], 3)]), 60, "L2", 1).missing).toEqual([]);
    expect(run(race(55, [climb("Hill", 1, [4, 5], 10), climb("Wall", 20, [1, 2], 20)], false), 90, "L2", 1).missing).toEqual([]);
  });

  it("gives the same workout for the same seed", () => {
    expect(run(hilly(), 90, "L2", 5)).toEqual(run(hilly(), 90, "L2", 5));
  });
});

it("reads the lap fields and refuses wrong ones", () => {
  expect(parseCourse(hilly()).ok).toBe(true);
  expect(parseCourse({ ...hilly(), is_lap: "yes" })).toEqual({ ok: false, errors: ["is_lap must be true or false"] });
  expect(parseCourse({ ...hilly(), lap_messages: [1] }).ok).toBe(false);
});
