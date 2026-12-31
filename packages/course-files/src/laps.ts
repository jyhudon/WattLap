/**
 * Races on a short lap: the lap is ridden again and again until the workout
 * time runs out, and every feature of the lap is in every lap.
 *
 * The Architect condenses a race into the chosen time. That suits a race of
 * six hours, not a lap of twenty minutes. So the laps are written out as one
 * longer race first. The Architect and the Optimizer then do their work as
 * they do for any race, and neither is changed.
 */
import { buildCourseSkeleton, convertRawToRaceConfig, optimizeWorkout } from "@wattlap/core";
import type { CourseEvent, CourseSkeleton, DifficultyOverlay, FitnessSignature, OptimizeWorkoutResult, RawFeature, RawRaceBlueprint } from "@wattlap/core";
import type { LapFeature, RaceCourse } from "./types.js";

/** A lap at least this long is condensed like any other race */
export const SHORT_LAP_MIN = 60;
/** The engine raises its fatigue floor with every sector */
const MAX_SECTORS = 9;
/** Efforts grow from the first lap to the last by this much around the file's figure */
const BUILD_UP = 0.06;
const VARIATIONS = 12;
/** Times a variation is adjusted before the next one is tried */
const ADJUSTMENTS = 12;
/** Shortest part of its planned time that a climb may get. The engine ends one early when the rider is empty. */
const IN_FULL = 0.95;
const CLOSE_ENOUGH = 0.04;

export interface LapPlan {
  laps: number;
  /** Time for one lap once the laps fill the workout exactly */
  lapMin: number;
}

const expectedLapMin = (race: RawRaceBlueprint): number =>
  race.total_duration_min ?? race.winner_time_min ?? (race.total_race_time_est_h ?? 0) * 60;

const isNeutral = (f: RawFeature) => f.feature_type === "neutral_start";
const allFeatures = (race: RawRaceBlueprint): LapFeature[] => race.sectors.flatMap((s) => (s.features ?? []) as LapFeature[]);
const warmUpMin = (race: RawRaceBlueprint): number => allFeatures(race).find(isNeutral)?.duration_range_min[0] ?? 0;

/** How many laps fill the workout. Undefined when the race is not a short lap. */
export function planLaps(race: RawRaceBlueprint | undefined, durationMin: number): LapPlan | undefined {
  if (!race || (race as RaceCourse).is_lap !== true) return undefined;
  const lap = expectedLapMin(race);
  if (!(lap > 0 && lap < SHORT_LAP_MIN) || !allFeatures(race).some((f) => !isNeutral(f))) return undefined;
  // Whole laps only, so that the workout ends on the finish line
  const time = Math.max(lap / 2, durationMin - warmUpMin(race));
  // The road between the features takes up the difference. Too little road is worse than too much.
  const misfit = (n: number) => {
    const by = Math.log(time / n / lap);
    return by < 0 ? -2 * by : by;
  };
  const fewer = Math.max(1, Math.floor(time / lap));
  const laps = misfit(fewer + 1) < misfit(fewer) ? fewer + 1 : fewer;
  return { laps, lapMin: time / laps };
}

/** Text for this lap: the last one for the last lap, the others in turn before it */
function forLap(texts: string[] | undefined, lap: number, laps: number): string | undefined {
  if (!texts?.length) return undefined;
  if (lap === laps - 1 || texts.length === 1) return texts.at(-1);
  return texts[lap % (texts.length - 1)];
}

/** Writes the laps out as one race that lasts as long as the workout */
export function writeOutLaps(race: RaceCourse, { laps, lapMin }: LapPlan): RawRaceBlueprint {
  const { measured: _, ...rest } = race;
  const lapKm = race.total_distance_km ?? 0;
  const features = allFeatures(race);
  const neutral = features.find(isNeutral);
  const course = features.filter((f) => !isNeutral(f));
  const total = warmUpMin(race) + laps * lapMin;
  const count = Math.min(laps, MAX_SECTORS);
  // The road between the features takes whatever time the lap has left
  const middle = (r: number | [number, number] | undefined, none = 0) => (r === undefined ? none : typeof r === "number" ? r : (r[0] + r[1]) / 2);
  const efforts = course.reduce((sum, f) => sum + middle(f.duration_range_min), 0);
  const gaps = course.map((f) => Math.max(0.1, middle(f.gap_to_next_min, 5)));
  const roadScale = Math.max(0.1, lapMin - efforts) / gaps.reduce((a, b) => a + b, 0);
  const edge = (i: number) => Math.round((i * laps) / count);

  const sectors = Array.from({ length: count }, (_x, i) => {
    const [from, to] = [edge(i), edge(i + 1)];
    const list: RawFeature[] = i === 0 && neutral ? [neutral] : [];
    for (let lap = from; lap < to; lap++) {
      const effort = laps > 1 ? 1 - BUILD_UP + (2 * BUILD_UP * lap) / (laps - 1) : 1;
      for (const [k, { lap_notes, ...f }] of course.entries()) {
        const grow = (n: number | undefined, by = effort) => (n === undefined ? undefined : Math.round(n * by * 1000) / 1000);
        list.push({
          ...f,
          id: `L${lap + 1}_${f.id ?? f.name}`,
          name: laps > 1 ? `${f.name} — ${lap === laps - 1 ? "Last lap" : `Lap ${lap + 1}`}` : f.name,
          ...(f.km_in_race !== undefined && { km_in_race: Math.round((f.km_in_race + lap * lapKm) * 100) / 100 }),
          ...(f.typical_IF !== undefined && { typical_IF: grow(f.typical_IF) }),
          ...(f.peak_IF !== undefined && { peak_IF: grow(f.peak_IF) }),
          ...(f.if_range && { if_range: [grow(f.if_range[0])!, grow(f.if_range[1])!] as [number, number] }),
          ...(f.typical_xssr !== undefined && { typical_xssr: Math.round(f.typical_xssr * effort ** 2) }),
          tactical_note: forLap(lap_notes, lap, laps) ?? f.tactical_note,
          // A fact is told once
          historical_significance: lap === 0 ? f.historical_significance : undefined,
          gap_to_next_min: Math.round(gaps[k]! * roadScale * 100) / 100,
          always_include: true,
        });
      }
    }
    const minutes = (to - from) * lapMin + (i === 0 ? warmUpMin(race) : 0);
    const isLast = to === laps;
    return {
      id: i + 1,
      name: laps === 1 ? "The lap" : to - from === 1 ? (isLast ? "Last lap" : `Lap ${to}`) : `Laps ${from + 1} to ${to}`,
      km_start: from * lapKm,
      km_end: to * lapKm,
      race_proportion: minutes / total,
      ds_message: forLap(race.lap_messages, isLast ? laps - 1 : from, laps) ?? race.sectors[0]!.ds_message,
      features: list,
    };
  });

  const profiles = race.difficulty_levels?.profiles;
  return {
    ...rest,
    total_distance_km: laps * lapKm,
    ...(race.total_elevation_gain_m !== undefined && { total_elevation_gain_m: laps * race.total_elevation_gain_m }),
    total_duration_min: total,
    winner_time_min: total,
    sectors,
    ...(profiles && {
      difficulty_levels: {
        ...race.difficulty_levels,
        profiles: Object.fromEntries(
          Object.entries(profiles).map(([level, p]) => [level, { ...p, sectors: stretch(p.sectors.map((s) => s.focus_seconds), count) }]),
        ),
      },
    }),
  } as RawRaceBlueprint;
}

/** The file's focus times from start to finish, for another number of sectors */
function stretch(focus: number[], count: number) {
  return Array.from({ length: count }, (_, i) => {
    const at = count > 1 ? (i * (focus.length - 1)) / (count - 1) : (focus.length - 1) / 2;
    const [a, b] = [focus[Math.floor(at)]!, focus[Math.ceil(at)]!];
    return { sector_id: i + 1, focus_seconds: Math.round(a + (b - a) * (at % 1)), focus_label: "" };
  });
}

type Sector = CourseSkeleton["sectors"][number];

export interface LapWorkout {
  skeleton: CourseSkeleton;
  result: OptimizeWorkoutResult;
  /** The race with its laps written out. The course view and the radio need it. */
  blueprint: RawRaceBlueprint;
  laps: number;
}

/**
 * The Optimizer drops the last features of a sector when its time runs out,
 * and ends a climb early when the rider is empty. On a lap nothing may be
 * missing. So where that happens, the invented attacks of that lap go first,
 * then recoveries get shorter or the climb a little easier.
 */
export function generateLapWorkout(race: RaceCourse, plan: LapPlan, difficulty: DifficultyOverlay, athlete: FitnessSignature, seed: number): LapWorkout {
  const blueprint = writeOutLaps(race, plan);
  const config = convertRawToRaceConfig(blueprint);
  let best: { skeleton: CourseSkeleton; result: OptimizeWorkoutResult; score: number } | undefined;
  for (let i = 0; i < VARIATIONS && best?.score !== 0; i++) {
    const variation = (seed + i * 7919) % 2 ** 31;
    let skeleton = buildCourseSkeleton(config, difficulty, config.total_duration_min, athlete, { seed: variation });
    for (let round = 0; round < ADJUSTMENTS; round++) {
      const result = optimizeWorkout(skeleton, { seed: variation });
      const seconds = new Map<string | undefined, number>();
      let total = 0;
      for (const e of result.timeline.events) {
        seconds.set(e.event_id, (seconds.get(e.event_id) ?? 0) + e.power_profile.length);
        total += e.power_profile.length;
      }
      const part = (e: CourseEvent) => (e.is_injected ? 1 : (seconds.get(e.event_id) ?? 0) / e.duration_range_s[0]);
      // Missing features count most, then climbs cut short, then the time
      const lost = skeleton.sectors.flatMap((s) => s.course_events.map(part)).reduce((sum, p) => sum + (p === 0 ? 10 : Math.max(0, IN_FULL - p)), 0);
      const score = lost + 5 * Math.max(0, Math.abs(total / skeleton.workout_duration_s - 1) - CLOSE_ENOUGH);
      if (!best || score < best.score) best = { skeleton, result, score };
      if (lost === 0) break;
      skeleton = { ...skeleton, sectors: skeleton.sectors.map((s) => (s.course_events.some((e) => part(e) < IN_FULL) ? makeRoom(s, part) : s)) };
    }
  }
  return { skeleton: best!.skeleton, result: best!.result, blueprint, laps: plan.laps };
}

function makeRoom(sector: Sector, part: (e: CourseEvent) => number): Sector {
  const events = sector.course_events;
  const invented = events.map((e) => e.is_injected === true).lastIndexOf(true);
  if (invented >= 0) return { ...sector, course_events: events.filter((_, i) => i !== invented) };
  const missing = events.some((e) => part(e) === 0);
  return {
    ...sector,
    course_events: events.map((e) => {
      if (missing) return { ...e, min_recovery_s: Math.round(e.min_recovery_s * 0.85) };
      if (part(e) >= IN_FULL) return e;
      return { ...e, intensity_range: [e.intensity_range[0] * 0.97, e.intensity_range[1] * 0.97] as [number, number] };
    }),
  };
}
