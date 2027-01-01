/** Follows the rider along the road and says what to do there. Used live, on the ride. */
import { simulateSecond, type FitnessSignature } from "@wattlap/core";
import type { RouteStep, RouteWorkout } from "./types.js";

/** Zwift cuts its distance off: 58.5 means anything from 58.50 to 58.59 */
const SHOWN_STEP_KM = 0.1;
/** Time for a new number to be drawn, captured and read */
const READING_DELAY_S = 0.5;

/** Smooths Zwift's distance, which moves in steps of 0.1 km, with the speed. */
export class Odometer {
  private km?: number;
  private shown?: number;
  private speed = 0;
  private odd = 0;
  /** Seconds since the last believed distance */
  blindFor = 0;

  update(shownKm: number | undefined, speedKmh: number | undefined, seconds: number): number | undefined {
    if (speedKmh !== undefined) this.speed = speedKmh;
    const before = this.km;
    if (this.km !== undefined) this.km += (this.speed * seconds) / 3600;
    this.blindFor += seconds;
    if (shownKm === undefined) return this.km;
    // A number that has just gone up by one step tells the place exactly
    const justChanged = this.shown !== undefined && Math.abs(shownKm - this.shown - SHOWN_STEP_KM) < 0.01;
    const sinceChangeKm = (this.speed * (this.blindFor / 2 + READING_DELAY_S)) / 3600;
    if (this.km === undefined) {
      this.km = shownKm + SHOWN_STEP_KM / 2;
      this.shown = shownKm;
      this.blindFor = 0;
    } else if (Math.abs(shownKm - this.km) > 0.35) {
      // One odd reading is a mistake. Several in a row are the truth.
      if (++this.odd >= 5) {
        this.km = shownKm + SHOWN_STEP_KM / 2;
        this.shown = shownKm;
        this.odd = this.blindFor = 0;
      }
    } else {
      const at = justChanged && this.blindFor < 3 ? shownKm + sinceChangeKm : Math.min(shownKm + SHOWN_STEP_KM, Math.max(shownKm, this.km));
      // Wait rather than step back a few metres, which could repeat a target change
      this.km = before !== undefined && before - at < 0.03 ? Math.max(before, at) : at;
      this.shown = shownKm;
      this.odd = this.blindFor = 0;
    }
    return this.km;
  }
}

export interface Guidance {
  step: RouteStep;
  index: number;
  next?: RouteStep;
  leftKm: number;
  nextClimb?: RouteStep;
  done: boolean;
}

export function guide({ steps }: Pick<RouteWorkout, "steps">, km: number): Guidance {
  const at = Math.max(0, km);
  const index = steps.findIndex((s) => at < s.toKm);
  if (index < 0) return { step: steps.at(-1)!, index: steps.length - 1, leftKm: 0, done: true };
  const step = steps[index]!;
  return { step, index, next: steps[index + 1], leftKm: step.toKm - at, nextClimb: steps.find((s) => s.kind === "climb" && s.fromKm > at), done: false };
}

/** Never let the reserve fall below this part of HIE */
const KEEP = 0.1;

/**
 * Keeps the rider's reserve from the power they really made. When a climb takes
 * longer than planned, its target comes down before the legs give out.
 */
export class LiveReserve {
  private mpa: number;
  private balance: number;
  private easing = false;

  constructor(private athlete: FitnessSignature) {
    this.mpa = athlete.PP;
    this.balance = athlete.HIE;
  }

  /** 0 to 1 */
  get reserve(): number {
    return Math.max(0, this.balance / this.athlete.HIE);
  }

  ride(watts: number, seconds: number): void {
    for (let i = 0; i < Math.round(seconds); i++) {
      const next = simulateSecond(watts, this.mpa, this.balance, this.athlete);
      this.mpa = next.mpa;
      this.balance = next.wp_balance;
    }
  }

  /** The planned target, or the most that lasts to the end of the step */
  target(step: RouteStep, secondsLeft: number): number {
    const { CP, HIE } = this.athlete;
    if (step.watts <= CP) return step.watts;
    const lasts = CP + Math.max(0, this.balance - KEEP * HIE) / Math.max(10, secondsLeft);
    // Ease only for a clear shortfall, and then stay eased until it is clearly gone
    this.easing = lasts < step.watts * (this.easing ? 1.03 : 0.97);
    return this.easing ? Math.min(step.watts, Math.round(lasts / 5) * 5) : step.watts;
  }
}

/** The hard effort the rider is in, or else the next one */
export interface EffortAhead {
  step: RouteStep;
  active: boolean;
  /** Seconds to its start, or to its end when it is active */
  inS: number;
}

/** What the Zwift window shows. Anything unreadable is left out. */
export interface Reading {
  distanceKm?: number;
  speedKmh?: number;
  power?: number;
}

export interface RideView extends Guidance {
  /** Place on the route */
  km: number;
  /** As Zwift shows it */
  speedKmh?: number;
  /** The step's target, or less when the reserve would not last */
  target: number;
  eased: boolean;
  power?: number;
  reserve: number;
  /** Left out after the last effort of the route */
  effort?: EffortAhead;
  /** Seconds since the distance was last read */
  blindFor: number;
  /** Things that happened just now */
  now: { change?: "up" | "down"; soon?: boolean; finished?: boolean };
}

/** Too early in a step to judge the pace */
const MIN_PACE_S = 30;
const SETTLE_S = 180;
const SOON_KM = 0.1;
/** A message further back than this was jumped over */
const FRESH_KM = 0.2;

/** One ride with the guide, fed with a reading about every second */
export class RouteRide {
  private odometer = new Odometer();
  private reserve: LiveReserve;
  private powers: number[] = [];
  private lastStep = -1;
  private stepFromKm = 0;
  private inStepS = 0;
  private warned = -1;
  private finished = false;
  private distance?: number;
  private speedKmh?: number;
  /** Kilometres between Zwift's counter and the place on the route */
  shiftKm = 0;

  constructor(
    private workout: Pick<RouteWorkout, "steps" | "story" | "samples">,
    athlete: FitnessSignature,
  ) {
    this.reserve = new LiveReserve(athlete);
  }

  take(seen: Reading, seconds: number): RideView | undefined {
    this.distance = this.odometer.update(seen.distanceKm, seen.speedKmh, seconds);
    this.speedKmh = seen.speedKmh ?? this.speedKmh;
    if (seen.power !== undefined) this.powers = [...this.powers.slice(-2), seen.power];
    const power = this.powers.length ? Math.round(this.powers.reduce((a, b) => a + b, 0) / this.powers.length) : undefined;
    if (power !== undefined) this.reserve.ride(power, seconds);
    this.inStepS += seconds;
    return this.view(power);
  }

  /** Moves the place on the route, when Zwift counted road before the start line */
  shift(km: number): RideView | undefined {
    this.shiftKm += km;
    return this.view(this.powers.at(-1));
  }

  atStart(): RideView | undefined {
    if (this.distance !== undefined) this.shiftKm = -this.distance;
    return this.view(this.powers.at(-1));
  }

  /** Planned second at this place */
  private planned(km: number): number {
    const { samples } = this.workout;
    let [lo, hi] = [0, samples.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid]!.km >= km) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  /** The planned time to the end of the step, corrected for how the step has gone so far */
  private secondsLeft(km: number, toKm: number, settleS = 0): number {
    const planned = this.planned(km) - this.planned(this.stepFromKm);
    const pace = planned < MIN_PACE_S ? 1 : Math.min(2, Math.max(0.8, this.inStepS / planned));
    // A few seconds early in a step say little about a long one
    const trust = settleS ? Math.min(1, planned / settleS) : 1;
    return (this.planned(toKm) - this.planned(km)) * (1 + (pace - 1) * trust);
  }

  private effort({ step, index, done }: Guidance, km: number): EffortAhead | undefined {
    if (done) return undefined;
    if (step.kind !== "road") return { step, active: true, inS: this.secondsLeft(km, step.toKm, SETTLE_S) };
    const next = this.workout.steps.slice(index + 1).find((s) => s.kind !== "road");
    return next && { step: next, active: false, inS: this.secondsLeft(km, step.toKm, SETTLE_S) + this.planned(next.fromKm) - this.planned(step.toKm) };
  }

  private view(power: number | undefined): RideView | undefined {
    if (this.distance === undefined) return undefined;
    const km = Math.max(0, this.distance + this.shiftKm);
    const g = guide(this.workout, km);
    const now: RideView["now"] = {};
    if (g.done && !this.finished) this.finished = now.finished = true;
    if (!g.done && g.index !== this.lastStep) {
      const before = this.workout.steps[this.lastStep];
      if (before && Math.abs(before.watts - g.step.watts) >= 5) now.change = g.step.watts > before.watts ? "up" : "down";
      this.lastStep = g.index;
      this.stepFromKm = km;
      this.inStepS = 0;
    }
    const target = this.reserve.target(g.step, this.secondsLeft(km, g.step.toKm));
    if (g.next && g.leftKm < SOON_KM && this.warned !== g.index) {
      this.warned = g.index;
      now.soon = !now.change;
    }
    return { ...g, km, speedKmh: this.speedKmh, target, eased: target < g.step.watts, power, reserve: this.reserve.reserve, effort: this.effort(g, km), blindFor: this.odometer.blindFor, now };
  }
}
