/** The road: height every 10 m for all laps, its climbs, and how fast a rider covers it. */
import type { RouteCourse } from "./types.js";

export const STEP_M = 10;
const G = 9.81;
/** Tuned on a recorded solo ride of a 38 km route: within 13 s all along it */
const DRAG = 0.214;
const PAVED = 0.004;
/** Rolling resistance of a road bike, after Zwift Insider's tests */
const ROLLING: Record<string, number> = { dirt: 0.016, gravel: 0.012, cobbles: 0.0065, wood: 0.0065, brick: 0.0055, grass: 0.042, snow: 0.0075 };

export interface Road {
  altitude: number[];
  rolling: number[];
  surface: Array<"tarmac" | "cobbles" | "gravel">;
  lapM: number;
  lengthM: number;
  laps: number;
}

export interface Climb {
  fromM: number;
  toM: number;
  gradePct: number;
  name: string;
  /** Not a hill but an attack on a flat stretch */
  attack?: boolean;
}

export function buildRoad(course: RouteCourse, wantedLaps = 1): Road {
  const { step_m, altitude_m } = course.profile;
  const laps = course.is_lap ? Math.max(1, Math.round(wantedLaps)) : 1;
  const lapM = Math.floor(((altitude_m.length - 1) * step_m) / STEP_M) * STEP_M;
  const heightAt = (m: number) => {
    const i = Math.min(altitude_m.length - 2, Math.floor(m / step_m));
    return altitude_m[i]! + (altitude_m[i + 1]! - altitude_m[i]!) * Math.min(1, m / step_m - i);
  };
  const n = lapM / STEP_M;
  const raw: number[] = [];
  for (let lap = 0; lap < laps; lap++) for (let i = 0; i < n; i++) raw.push(heightAt(i * STEP_M));
  raw.push(heightAt(lapM));
  const altitude = raw.map((_, i) => {
    const near = raw.slice(Math.max(0, i - 3), i + 4);
    return near.reduce((a, b) => a + b, 0) / near.length;
  });
  const types = raw.map((_, i) => {
    const km = ((i % n) * STEP_M) / 1000;
    return course.surfaces?.find((s) => km >= s.from_km && km < s.to_km)?.type.toLowerCase() ?? "";
  });
  return {
    altitude,
    rolling: types.map((t) => ROLLING[t] ?? PAVED),
    surface: types.map((t) => (t === "cobbles" ? "cobbles" : t === "dirt" || t === "gravel" ? "gravel" : "tarmac")),
    lapM,
    lengthM: lapM * laps,
    laps,
  };
}

const gradeAt = (road: Road, m: number): number => {
  const i = Math.min(road.altitude.length - 2, Math.max(0, Math.floor(m / STEP_M)));
  return (road.altitude[i + 1]! - road.altitude[i]!) / STEP_M;
};
export { gradeAt };

const COST_GRADE = 0.02;
const MIN_NET_GAIN_M = 12;

/** Stretches that gain at least 12 m more than a 2% road would. Each is as long as that stays true. */
export function findClimbs(road: Road, course: RouteCourse): Climb[] {
  const { altitude } = road;
  const found: Array<Omit<Climb, "name">> = [];
  const search = (a: number, b: number) => {
    let [best, from, to, start, sum] = [0, 0, 0, a, 0];
    for (let i = a; i < b; i++) {
      sum += altitude[i + 1]! - altitude[i]! - COST_GRADE * STEP_M;
      if (sum <= 0) [sum, start] = [0, i + 1];
      else if (sum > best) [best, from, to] = [sum, start, i + 1];
    }
    if (best < MIN_NET_GAIN_M) return;
    search(a, from);
    found.push({ fromM: from * STEP_M, toM: to * STEP_M, gradePct: ((altitude[to]! - altitude[from]!) / (to - from) / STEP_M) * 100 });
    search(to, b);
  };
  search(0, altitude.length - 1);

  return found.map((c) => {
    // The named climb that shares the most road with this one
    let name = "";
    let most = 0;
    for (const f of features(course, road)) {
      if (f.type !== "climb") continue;
      const shared = Math.min(c.toM, f.toM) - Math.max(c.fromM, f.fromM);
      if (shared > most && shared > 0.3 * Math.min(c.toM - c.fromM, f.toM - f.fromM)) [most, name] = [shared, f.name];
    }
    return { ...c, name: name || "Climb" };
  });
}

const QUIET_M = 9000;
const ATTACK_EVERY_M = 7000;
const ATTACK_M = 800;
const WARM_UP_M = 4000;

/** Attacks on long stretches with no climb or sprint, so that flat routes ride like a race too */
export function planAttacks(road: Road, course: RouteCourse, climbs: Climb[], random: () => number): Climb[] {
  const busy = [...climbs, ...features(course, road).filter((f) => f.type === "sprint")].sort((a, b) => a.fromM - b.fromM);
  const attacks: Climb[] = [];
  let from = WARM_UP_M;
  for (const to of [...busy.map((b) => b.fromM), road.lengthM]) {
    const quiet = to - from;
    if (quiet > QUIET_M) {
      const count = Math.floor(quiet / ATTACK_EVERY_M);
      for (let i = 1; i <= count; i++) {
        const at = from + (quiet * (i + (random() - 0.5) * 0.3)) / (count + 1);
        const fromM = Math.round(at / STEP_M) * STEP_M;
        attacks.push({ fromM, toM: fromM + ATTACK_M, gradePct: 0, name: "Attack", attack: true });
      }
    }
    from = Math.max(from, busy.find((b) => b.fromM === to)?.toM ?? to);
  }
  // Every race has something happening in its second half
  const [a, b] = [road.lengthM * 0.45, road.lengthM * 0.68];
  if (![...climbs, ...attacks].some((c) => c.fromM < b && c.toM > a)) {
    const fromM = Math.round((a + (b - a - ATTACK_M) * random()) / STEP_M) * STEP_M;
    if (fromM > 0) attacks.push({ fromM, toM: fromM + ATTACK_M, gradePct: 0, name: "Attack", attack: true });
  }
  return attacks;
}

export interface PlacedFeature {
  id: string;
  type: "climb" | "sprint";
  name: string;
  fromM: number;
  toM: number;
  lap: number;
}

/** The course's named climbs and sprints, on every lap */
export function features(course: RouteCourse, road: Road): PlacedFeature[] {
  return Array.from({ length: road.laps }, (_, lap) =>
    (course.features ?? []).map((f) => ({
      id: f.id,
      type: f.type,
      name: f.name,
      fromM: f.from_km * 1000 + lap * road.lapM,
      toM: Math.min(road.lengthM, f.to_km * 1000 + lap * road.lapM),
      lap,
    })),
  )
    .flat()
    .sort((a, b) => a.fromM - b.fromM);
}

export interface RideLog {
  /** Metres after each second */
  at: number[];
  watts: number[];
}

/** Rides the road second by second */
export function ride(road: Road, power: (metres: number, second: number) => number, systemWeightKg: number): RideLog {
  const at: number[] = [];
  const watts: number[] = [];
  let [v, d] = [0.5, 0];
  while (d < road.lengthM && at.length < 60_000) {
    const slope = gradeAt(road, d);
    const p = power(d, at.length);
    const roll = road.rolling[Math.floor(d / STEP_M)]!;
    const force = p / Math.max(v, 1) - roll * systemWeightKg * G - DRAG * v * v - (systemWeightKg * G * slope) / Math.sqrt(1 + slope * slope);
    v = Math.max(0.8, Math.min(30, v + force / systemWeightKg));
    d += v;
    at.push(Math.min(d, road.lengthM));
    watts.push(p);
  }
  return { at, watts };
}

/** Seconds until this place is reached */
export function secondAt(log: RideLog, metres: number): number {
  if (metres <= 0) return 0;
  let [lo, hi] = [0, log.at.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (log.at[mid]! >= metres) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}
