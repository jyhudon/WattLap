/**
 * Lays a whole Zwift route out for the unchanged Optimizer.
 *
 * The Architect condenses a race into a chosen time. Here the road decides the
 * time, so this step takes the Architect's place: sectors start at the foot of
 * a climb and last as long as the road takes. The Optimizer fills the road
 * between climbs as it does for races. Its result is then tied to kilometres.
 */
import { calculateSectorXSSTargets, calculateStrain, calculateWorkAllocation, optimizeWorkout, SeededRng, simulateSecond, validateSkeleton } from "@wattlap/core";
import type { CourseSkeleton, FitnessSignature } from "@wattlap/core";
import type { CourseSample } from "@wattlap/course-model";
import { climbIntensity, LEVELS } from "./levels.js";
import { buildRoad, features, findClimbs, gradeAt, planAttacks, ride, secondAt, STEP_M, type Climb, type Road } from "./road.js";
import { ownLines } from "./story.js";
import type { Level, RouteCourse, RouteOptions, RouteStep, RouteWorkout, StepKind } from "./types.js";

export const DEFAULT_SYSTEM_WEIGHT_KG = 83;
/** The engine raises its fatigue floor with every sector */
const MAX_SECTORS = 10;
const GROUP_GAP_M = 800;
const TRANSITION_S = 30;
const VARIATIONS = 12;
const ON_TIME_S = 5;

type SkeletonEvent = CourseSkeleton["sectors"][number]["course_events"][number];

interface Layout {
  skeleton: CourseSkeleton;
  /** Climb behind each event id */
  climbs: Map<string, Climb>;
}

interface Attempt {
  timeline: ReturnType<typeof optimizeWorkout>["timeline"];
  layout: Layout;
  power: number[];
  /** Largest time between a climb in the workout and on the road */
  missS: number;
  score: number;
}

export function generateRouteWorkout(course: RouteCourse, options: RouteOptions): RouteWorkout {
  const { athlete, level, seed } = options;
  const kg = options.systemWeightKg ?? DEFAULT_SYSTEM_WEIGHT_KG;
  const road = buildRoad(course, options.laps);
  const hills = findClimbs(road, course);
  const rng = new SeededRng(seed);
  const efforts = [...hills, ...planAttacks(road, course, hills, () => rng.next())].sort((a, b) => a.fromM - b.fromM);
  const groups = groupClimbs(efforts);

  const attempts: Attempt[] = [];
  for (let i = 0; i < VARIATIONS; i++) {
    const attempt = tryVariation(road, groups, athlete, level, kg, (seed + i * 7919) >>> 0);
    if (attempt) attempts.push(attempt);
  }
  if (attempts.length === 0) throw new Error("This route could not be turned into a workout.");
  // On time first, then closest to the engine's own load target
  const best = attempts.sort((a, b) => Number(a.missS > 15) - Number(b.missS > 15) || (a.missS > 15 ? a.missS - b.missS : b.score - a.score))[0]!;

  const placed = tieToRoad(road, best, athlete, level, kg);
  const steps = keepPossible(road, addSprints(course, road, placed.steps, athlete, level), athlete, kg);
  const log = ride(road, (m) => wattsAt(steps, m), kg);
  for (const s of steps) s.seconds = secondAt(log, s.toKm * 1000) - secondAt(log, s.fromKm * 1000);

  const { samples, xss, lowestReserve } = describe(road, log.at, log.watts, athlete);
  return {
    name: course.name,
    level,
    laps: road.laps,
    km: road.lengthM / 1000,
    seconds: samples.length,
    xss,
    avgWatts: log.watts.reduce((a, b) => a + b, 0) / log.watts.length,
    climbedM: road.altitude.reduce((sum, h, i) => sum + (i ? Math.max(0, h - road.altitude[i - 1]!) : 0), 0),
    lowestReserve,
    steps,
    samples,
    profile: road.altitude.filter((_, i) => (i * STEP_M) % 100 === 0),
    story: ownLines(course, road, samples, log, seed),
    surfaces: Array.from({ length: road.laps }, (_, lap) =>
      (course.surfaces ?? []).map((s) => ({ fromKm: s.from_km + (lap * road.lapM) / 1000, toKm: s.to_km + (lap * road.lapM) / 1000, type: s.type })),
    ).flat(),
    seed,
  };
}

/** Climbs close together share a sector. Then the closest groups are joined until few enough are left. */
function groupClimbs(climbs: Climb[]): Climb[][] {
  const groups: Climb[][] = [];
  for (const c of climbs) {
    const last = groups.at(-1);
    if (last && c.fromM - last.at(-1)!.toM < GROUP_GAP_M) last.push(c);
    else groups.push([c]);
  }
  while (groups.length + 1 > MAX_SECTORS) {
    let closest = 1;
    const gap = (i: number) => groups[i]![0]!.fromM - groups[i - 1]!.at(-1)!.toM;
    for (let i = 2; i < groups.length; i++) if (gap(i) < gap(closest)) closest = i;
    groups[closest - 1]!.push(...groups.splice(closest, 1)[0]!);
  }
  return groups;
}

/** Generate, ride it on the road, correct the sector times, and repeat until both agree */
function tryVariation(road: Road, groups: Climb[][], athlete: FitnessSignature, level: Level, kg: number, seed: number): Attempt | undefined {
  // A first climb right at the start has no road before it for a warm-up sector
  const starts = [0, ...groups.map((g) => g[0]!.fromM)];
  let power: number[] | undefined;
  let result: ReturnType<typeof optimizeWorkout> | undefined;
  let layout: Layout | undefined;
  let ends: number[] = [];
  for (let round = 0; round < 8; round++) {
    const now = power;
    const log = ride(road, now ? (_, t) => now[t] ?? 0.6 * athlete.CP : () => 0.75 * athlete.CP, kg);
    const total = log.at.length;
    const feet = starts.map((m) => secondAt(log, m));
    if (now) {
      const drift = Math.max(Math.abs(total - now.length), ...feet.slice(1).map((f, i) => Math.abs(f - (ends[i] ?? 0))));
      if (drift <= ON_TIME_S) break;
    }
    const seconds = feet.map((f, i) => Math.max(40, (feet[i + 1] ?? total) - f - (i < feet.length - 1 ? TRANSITION_S : 0)));
    layout = buildLayout(road, groups, seconds, athlete, level, kg, log.at);
    try {
      validateSkeleton(layout.skeleton);
      result = optimizeWorkout(layout.skeleton, { seed });
    } catch {
      return undefined;
    }
    power = [];
    ends = [];
    for (const e of result.timeline.events) {
      for (const p of e.power_profile) power.push(p);
      if (e.event_type === "inter-sector-transition") ends.push(power.length);
    }
  }
  if (!result || !power || !layout) return undefined;
  const final = power;
  const log = ride(road, (_, t) => final[t] ?? 0.6 * athlete.CP, kg);
  let t = 0;
  let missS = Math.abs(log.at.length - final.length);
  const done = new Set<string>();
  for (const e of result.timeline.events) {
    const climb = e.event_id ? layout.climbs.get(e.event_id) : undefined;
    if (climb) {
      done.add(e.event_id!);
      missS = Math.max(missS, Math.abs(t - secondAt(log, climb.fromM)));
    }
    t += e.power_profile.length;
  }
  if (done.size < layout.climbs.size) missS += 1000;
  const wanted = layout.skeleton.sectors.reduce((sum, s) => sum + s.xss_targets.total, 0);
  return { timeline: result.timeline, layout, power: final, missS, score: result.timeline.actual_xss.total / wanted };
}

function buildLayout(road: Road, groups: Climb[][], seconds: number[], athlete: FitnessSignature, level: Level, kg: number, at: number[]): Layout {
  const { focusS, overlay } = LEVELS[level];
  const total = seconds.reduce((a, b) => a + b, 0);
  const climbs = new Map<string, Climb>();
  const sectors = seconds.map((duration, i) => {
    const events: SkeletonEvent[] = [];
    const add = (id: string, type: "technical" | "climb", length: number, intensity: number, recovery: number) =>
      events.push({
        event_id: id,
        event_type: type,
        terrain_event_id: id,
        duration_range_s: [Math.round(length), Math.round(length)],
        character: "mixed",
        surface: "tarmac",
        position_in_sector: events.length,
        position_hint_fraction: Math.min(0.99, 0.01 + 0.02 * events.length),
        intensity_range: [+(intensity - 0.01).toFixed(3), +(intensity + 0.01).toFixed(3)],
        min_recovery_s: Math.round(recovery),
        target_mpa_recovery_pct: null,
        duration_mode: "time_based",
        ...(type === "climb" && { xssr_range: [80, 120] }),
      } as SkeletonEvent);
    if (i === 0) {
      // A warm-up in five steps
      const length = Math.min(600, duration * 0.5);
      for (let q = 0; q < 5; q++) add(`warm_${q}`, "technical", length / 5, 0.5 + 0.06 * q, 0);
    }
    (groups[i - 1] ?? []).forEach((c, q, group) => {
      const length = climbSeconds(road, c, athlete, level, kg);
      const next = group[q + 1];
      const gap = next ? timeBetween(at, c.toM, next.fromM) : 0;
      const id = `climb_${i}_${q}`;
      climbs.set(id, c);
      add(id, "climb", Math.max(5, Math.min(length, duration - 5)), climbIntensity(length, level, athlete), gap);
    });
    return {
      sector_id: i + 1,
      sector_name: i ? `From ${groups[i - 1]![0]!.name}` : "Start",
      duration_fraction: duration / total,
      duration_target_s: duration,
      focus_duration_s: focusS,
      xss_targets: calculateSectorXSSTargets(focusS, duration, athlete),
      course_events: events,
    };
  });
  return { skeleton: { workout_duration_s: total, athlete, difficulty_overlay: overlay, sectors }, climbs };
}

const timeBetween = (at: number[], fromM: number, toM: number) => {
  const log = { at, watts: [] };
  return secondAt(log, toM) - secondAt(log, fromM);
};

/** How long the climb takes at the target for a climb that long */
function climbSeconds(road: Road, c: Climb, athlete: FitnessSignature, level: Level, kg: number): number {
  const a = c.fromM / STEP_M;
  const part: Road = {
    ...road,
    altitude: road.altitude.slice(a, c.toM / STEP_M + 1),
    rolling: road.rolling.slice(a, c.toM / STEP_M + 1),
    lengthM: c.toM - c.fromM,
  };
  let seconds = 300;
  for (let i = 0; i < 6; i++) {
    const watts = climbIntensity(seconds, level, athlete) * athlete.CP;
    seconds = Math.max(5, ride(part, () => watts, kg).at.length);
  }
  return seconds;
}

const LABELS: Array<[string, string]> = [
  ["warm", "Warm-up"],
  ["recovery", "Recover"],
  ["tempo", "Tempo"],
  ["peloton", "Easy, bunch regroups"],
  ["positioning", "Hold position"],
  ["paceline", "Take your pull"],
  ["chase", "Chase"],
  ["attack", "Attack"],
  ["surge", "Surge"],
  ["bridge", "Bridge the gap"],
  ["sprint", "Sprint"],
  ["final", "Steady"],
];

/** Gives every step of the workout a place on the road */
function tieToRoad(road: Road, { timeline, layout, power }: Attempt, athlete: FitnessSignature, level: Level, kg: number): { steps: RouteStep[] } {
  const log = ride(road, (_, t) => power[t] ?? 0.6 * athlete.CP, kg);
  const metres = (t: number) => (t <= 0 ? 0 : log.at[Math.min(log.at.length, t) - 1]!);
  const pieces: Array<{ from: number; to: number; watts: number; kind: StepKind; label: string; gradePct?: number }> = [];
  let t = 0;
  for (const e of timeline.events) {
    const id = e.event_id ?? "";
    const climb = layout.climbs.get(id);
    const profile = e.power_profile;
    if (!climb) {
      const label = e.event_type === "inter-sector-transition" ? "Easy before the climb" : (LABELS.find(([k]) => id.replace(/^injected_\d+_/, "").startsWith(k))?.[1] ?? "Steady");
      for (let i = 0; i < profile.length; ) {
        let j = i;
        while (j < profile.length && Math.abs(profile[j]! - profile[i]!) <= 5) j++;
        const watts = (profile.slice(i, j).reduce((a, b) => a + b, 0) / (j - i)) * LEVELS[level].road;
        pieces.push({ from: metres(t + i), to: metres(t + j), watts, kind: "road", label });
        i = j;
      }
    } else {
      const watts = profile.reduce((a, b) => a + b, 0) / Math.max(1, profile.length);
      pieces.push({ from: climb.fromM, to: climb.toM, watts, kind: climb.attack ? "attack" : "climb", label: climb.name, ...(!climb.attack && { gradePct: +climb.gradePct.toFixed(1) }) });
    }
    t += profile.length;
  }

  // Climbs sit exactly on the road. The rest fills the space around them.
  const climbs = pieces.filter((p) => p.kind !== "road").sort((a, b) => a.from - b.from);
  const rest = pieces.filter((p) => p.kind === "road" && p.to > p.from);
  const steps: RouteStep[] = [];
  const push = (p: (typeof pieces)[number], from: number, to: number) => {
    if (to - from < 1) return;
    const last = steps.at(-1);
    const watts = Math.round(p.watts);
    const short = p.kind === "road" && last?.kind === "road" && (to - from < 120 || (last.label === p.label && Math.abs(last.watts - watts) < 4));
    if (short) last.toKm = to / 1000;
    else steps.push({ fromKm: from / 1000, toKm: to / 1000, watts, kind: p.kind, label: p.label, ...(p.gradePct !== undefined && { gradePct: p.gradePct }), seconds: 0 });
  };
  const fill = (from: number, to: number) => {
    let at = from;
    for (const p of rest) {
      if (p.to <= at || p.from >= to) continue;
      const end = Math.min(p.to, to);
      push(p, at, end);
      at = end;
    }
    if (at >= to) return;
    const last = steps.at(-1);
    if (last?.kind === "road" && last.toKm * 1000 === at) last.toKm = to / 1000;
    else push({ from: at, to, watts: 0.65 * athlete.CP, kind: "road", label: "Recover" }, at, to);
  };
  let at = 0;
  for (const c of climbs) {
    fill(at, c.from);
    push(c, c.from, c.to);
    at = c.to;
  }
  fill(at, road.lengthM);
  steps.forEach((s, i) => {
    if (s.label === "Easy before the climb" && steps[i + 1]?.kind !== "climb") s.label = "Easy, get ready";
  });
  // Slivers of road under a metre were left out
  steps.forEach((s, i) => (s.toKm = steps[i + 1]?.fromKm ?? road.lengthM / 1000));
  return { steps };
}

const MIN_SPRINT_M = 100;
const MAX_SPRINT_M = 350;

/** The route's own sprints, where they do not fall on a climb */
function addSprints(course: RouteCourse, road: Road, steps: RouteStep[], athlete: FitnessSignature, level: Level): RouteStep[] {
  let result = steps;
  for (const f of features(course, road)) {
    if (f.type !== "sprint" || f.toM - f.fromM < MIN_SPRINT_M || f.fromM < 3000) continue;
    const [from, to] = [f.fromM / 1000, Math.min(f.toM, f.fromM + MAX_SPRINT_M) / 1000];
    if (result.some((s) => s.kind !== "road" && s.fromKm < to + 0.3 && s.toKm > from - 0.3)) continue;
    const sprint: RouteStep = { fromKm: from, toKm: to, watts: Math.round(LEVELS[level].sprint * athlete.CP), kind: "sprint", label: f.name, seconds: 0 };
    result = result.flatMap((s) => {
      if (s.toKm <= from || s.fromKm >= to) return [s];
      return [
        ...(s.fromKm < from ? [{ ...s, toKm: from }] : []),
        ...(s.fromKm <= from ? [sprint] : []),
        ...(s.toKm > to ? [{ ...s, fromKm: to }] : []),
      ];
    });
  }
  return result;
}

const wattsAt = (steps: RouteStep[], metres: number) => (steps.find((s) => metres < s.toKm * 1000) ?? steps.at(-1)!).watts;

/** Never plan a target the rider cannot reach: keep part of the reserve at every moment */
function keepPossible(road: Road, steps: RouteStep[], athlete: FitnessSignature, kg: number): RouteStep[] {
  const safe = steps.map((s) => ({ ...s }));
  for (let round = 0; round < 60; round++) {
    const log = ride(road, (m) => wattsAt(safe, m), kg);
    let [mpa, balance] = [athlete.PP, athlete.HIE];
    let hard: RouteStep | undefined;
    for (let t = 0; t < log.at.length && !hard; t++) {
      const p = log.watts[t]!;
      ({ mpa, wp_balance: balance } = simulateSecond(p, mpa, balance, athlete));
      if (p > athlete.CP && (balance < 0.15 * athlete.HIE || mpa < p * 1.1)) hard = safe.find((s) => log.at[t]! <= s.toKm * 1000);
    }
    if (!hard) break;
    hard.watts = Math.round(Math.max(athlete.CP * 0.95, hard.watts * 0.97));
    if (hard.watts > athlete.CP * 0.96) continue;
    // This one is at threshold already, so what came before it has to give
    const before = safe.slice(0, safe.indexOf(hard)).reverse().find((s) => s.watts > athlete.CP);
    if (!before) break;
    before.watts = Math.round(before.watts * 0.97);
  }
  return safe;
}

/** What the engine's own physics say about this ride */
function describe(road: Road, at: number[], watts: number[], athlete: FitnessSignature) {
  const norm = (athlete.PP / (athlete.CP * athlete.CP)) * (100 / 3600);
  const xss = { low: 0, high: 0, peak: 0, total: 0 };
  let [mpa, balance, lowest] = [athlete.PP, athlete.HIE, 1];
  const samples = at.map((m, t): CourseSample => {
    const p = watts[t]!;
    ({ mpa, wp_balance: balance } = simulateSecond(p, mpa, balance, athlete));
    lowest = Math.min(lowest, balance / athlete.HIE);
    if (p > 0) {
      const { strain_rate } = calculateStrain(p, mpa, athlete);
      const work = calculateWorkAllocation(p, athlete);
      for (const k of ["low", "high", "peak"] as const) xss[k] += strain_rate * (work[k] / p) * norm;
    }
    const i = Math.min(road.altitude.length - 1, Math.floor(m / STEP_M));
    return { km: m / 1000, heightM: road.altitude[i]!, gradientPct: gradeAt(road, m) * 100, surface: road.surface[i]!, targetW: p, mpaW: mpa, realRaceKm: m / 1000 };
  });
  xss.total = xss.low + xss.high + xss.peak;
  return { samples, xss, lowestReserve: lowest };
}
