/**
 * Turns target power and features into a road: speed, distance, height and
 * the matching point in the real race. See specs/COURSE_VIEW_SPEC.md section 6.
 */
import { simulateSecond } from "@wattlap/core";
import type { FitnessSignature } from "@wattlap/core";
import type { CourseFeature, CourseSample } from "./types.js";

const GRAVITY = 9.81;
const ROLLING_RESISTANCE = 0.005;
const AIR_DENSITY = 1.2;
const DRAG_AREA = 0.32;
const DRIVETRAIN = 0.97;
const MAX_SPEED = 20; // m/s
const SPEED_LAG_S = 6;

const BASE_HEIGHT_M = 20;
const MAX_DESCENT = 0.06;
const LINK_SPEED_ESTIMATE = 9; // m/s
const MAX_RAMP_S = 6;

/** Steady speed (m/s) for a power and gradient, by bisection. */
export function steadySpeed(powerW: number, gradient: number, massKg: number): number {
  const drive = Math.max(0, powerW) * DRIVETRAIN;
  let lo = 0;
  let hi = MAX_SPEED;
  for (let i = 0; i < 30; i++) {
    const v = (lo + hi) / 2;
    const needed =
      massKg * GRAVITY * (gradient + ROLLING_RESISTANCE) * v + 0.5 * AIR_DENSITY * DRAG_AREA * v ** 3;
    if (needed > drive) hi = v;
    else lo = v;
  }
  return lo;
}

export function buildSamples(
  power: number[],
  features: CourseFeature[],
  athlete: FitnessSignature,
  realRaceKm: number,
  massKg: number,
): CourseSample[] {
  const samples: CourseSample[] = [];
  let km = 0;
  let height = BASE_HEIGHT_M;
  let speed = 0;
  let mpa = athlete.PP;
  let wpBalance = athlete.HIE;

  const ride = (from: number, to: number, feature: CourseFeature | null) => {
    const n = to - from;
    const linkPeak = -Math.min(
      MAX_DESCENT,
      (2 * Math.max(0, height - BASE_HEIGHT_M)) / (LINK_SPEED_ESTIMATE * Math.max(1, n)),
    );
    const ramp = Math.min(MAX_RAMP_S, n / 4);
    for (let i = 0; i < n; i++) {
      const p = power[from + i]!;
      let gradient = feature
        ? (feature.avgGradientPct / 100) * Math.min(1, (i + 1) / ramp, (n - i) / ramp)
        : linkPeak * Math.sin((Math.PI * (i + 0.5)) / n) ** 2;

      speed += (steadySpeed(p, gradient, massKg) - speed) / SPEED_LAG_S;
      if (gradient < 0 && height + gradient * speed < BASE_HEIGHT_M) gradient = 0;
      km += speed / 1000;
      height += speed * gradient;

      const sim = simulateSecond(p, mpa, wpBalance, athlete);
      mpa = sim.mpa;
      wpBalance = sim.wp_balance;

      samples.push({
        km,
        heightM: height,
        gradientPct: gradient * 100,
        surface: feature?.surface ?? "tarmac",
        targetW: p,
        mpaW: mpa,
        realRaceKm: 0,
      });
    }
  };

  let t = 0;
  for (const f of features) {
    if (f.startS > t) ride(t, f.startS, null);
    ride(f.startS, f.endS, f);
    t = f.endS;
  }
  if (t < power.length) ride(t, power.length, null);

  assignRealKm(samples, features, realRaceKm);
  return samples;
}

/** Pins ridden features to their real km and interpolates between them. Never decreases. */
function assignRealKm(samples: CourseSample[], features: CourseFeature[], realRaceKm: number): void {
  if (realRaceKm <= 0 || samples.length === 0) return;
  const pinned = features.filter((f) => f.realKmStart !== undefined);
  const pins: Array<[number, number]> = [[0, 0]];
  const push = (km: number, real: number) =>
    pins.push([km, Math.min(realRaceKm, Math.max(pins.at(-1)![1], real))]);

  pinned.forEach((f, i) => {
    const next = pinned[i + 1]?.realKmStart ?? realRaceKm;
    const start = f.realKmStart!;
    push(samples[Math.max(0, f.startS - 1)]!.km, start);
    // A ride that ends on its last feature still ends at the real finish line
    if (f.endS === samples.length) return;
    push(samples[f.endS - 1]!.km, Math.min(start + (f.realLengthKm ?? 0), Math.max(start, next)));
  });
  pins.push([samples.at(-1)!.km, realRaceKm]);

  let i = 1;
  for (const s of samples) {
    while (i < pins.length - 1 && pins[i]![0] < s.km) i++;
    const [a, ra] = pins[i - 1]!;
    const [b, rb] = pins[i]!;
    // At or past the pin use its exact value, so rounding never moves the rider back
    s.realRaceKm = s.km >= b ? rb : Math.min(rb, ra + (rb - ra) * Math.max(0, (s.km - a) / (b - a)));
  }
}
