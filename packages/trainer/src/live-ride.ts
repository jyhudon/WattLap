/**
 * A WattLap workout ridden live. Owns the clock, the road sent to the trainer, the gears,
 * the radio's timing and the ride log. Knows nothing about Bluetooth, sound or the screen.
 *
 * The race moves by planned time. The clock runs while the rider pedals and the trainer is
 * connected, and waits otherwise.
 */
import type { FitnessSignature } from "@wattlap/core";
import {
  CompanionClock,
  hardEfforts,
  SHOUT_BEFORE_END_S,
  type CourseModel,
  type PositionSource,
  type RideState,
  type StoryBeat,
} from "@wattlap/course-model";
import { clamp, feltSlope, RealGear, slopeToSend } from "./road-feel.js";
import { RideLog, type RideSecond } from "./ride-log.js";
import { planRoad, type PlanPoint } from "./road-plan.js";
import { Shifter, type CadenceRange } from "./shifter.js";

export interface RideSettings {
  cadence: CadenceRange;
  /** 100 is the full slope */
  difficultyPct: number;
  /** 100 is the workout as planned */
  intensityPct: number;
}

export interface RoadTrainer {
  readonly connected: boolean;
  setSlope(pct: number): void;
}

export interface EffortEnding {
  secondsLeft: number;
  /** Average planned watts of the effort divided by threshold */
  intensity: number;
  effortNumber: number;
  featureName?: string;
}

export interface RideRadio {
  say(beat: StoryBeat): unknown;
  prepare(beat: StoryBeat): void;
  stop(): void;
  effortEnding?(effort: EffortEnding): unknown;
}

export interface Reading {
  watts?: number;
  rpm?: number;
  speedMs?: number;
}

export interface RideSnapshot {
  second: number;
  ridden: RideSecond[];
}

/** Why a ride that should run does not */
export type Waiting = "pedals" | "connection" | null;

const PEDALLING_RPM = 30;
const STOPPED_S = 8;
const SILENT_S = 4;
const SHOUT_MIN_SHARE = 0.8;
/** A message older than this was jumped over */
const FRESH_S = 5;
const SEND_EVERY_S = 0.5;
const SMALLEST_CHANGE_PCT = 0.05;

export class LiveRide implements PositionSource {
  readonly gear: RealGear;
  readonly shifter = new Shifter();
  readonly log: RideLog;
  radio?: RideRadio;

  private readonly clock: CompanionClock;
  private readonly plan: (second: number) => PlanPoint;
  private readonly efforts: ReturnType<typeof hardEfforts>;
  private readonly shouted = new Set<number>();
  private wanted = false;
  private beat?: StoryBeat;

  private ticked?: number;
  private heardAt = -Infinity;
  private pedalledAt = -Infinity;
  private lowReadings = 0;
  private watts = 0;
  private smoothWatts = 0;
  private rpm = 0;
  private speed = 0;
  private readSpeed = 0;
  private realRatio: number;
  private road = 0;
  private target: number;
  private sent = { pct: NaN, at: -Infinity };
  private bucket = { second: -1, watts: 0, n: 0 };

  constructor(
    readonly model: CourseModel,
    private readonly athlete: FitnessSignature,
    private readonly trainer: RoadTrainer,
    public settings: RideSettings,
    saved?: RideSnapshot,
    private readonly now: () => number = Date.now,
  ) {
    this.clock = new CompanionClock(
      model.totalSeconds,
      saved && { baseS: saved.second, runningSinceMs: null, started: true },
      now,
    );
    this.log = new RideLog(athlete, saved?.ridden);
    this.plan = planRoad(model.samples);
    this.efforts = hardEfforts(model.samples, athlete.CP);
    this.gear = new RealGear();
    this.realRatio = this.gear.value;
    this.target = this.easyWatts;
    if (saved) this.beat = this.beatAt(saved.second);
  }

  // ─── Rider's controls ────────────────────────────────────────────────────

  start(): void {
    this.wanted = true;
  }
  resume(): void {
    this.wanted = true;
  }
  pause(): void {
    this.wanted = false;
    this.hold();
  }
  nudge(seconds: number): void {
    this.jumpTo(this.clock.current().second + seconds);
  }
  jumpTo(second: number): void {
    this.radio?.stop();
    this.clock.jumpTo(second);
  }

  // ─── What the screen shows ───────────────────────────────────────────────

  current(): { state: RideState; second: number; livePowerW: number } {
    return { ...this.clock.current(), livePowerW: this.smoothWatts };
  }
  get waiting(): Waiting {
    const { state } = this.clock.current();
    if (!this.wanted || state === "riding" || state === "finished") return null;
    return this.trainer.connected ? "pedals" : "connection";
  }
  get cadence(): number {
    return this.rpm;
  }
  targetAt(second: number): number {
    const i = Math.min(this.model.totalSeconds - 1, Math.max(0, Math.floor(second)));
    return (this.model.samples[i]!.targetW * this.settings.intensityPct) / 100;
  }
  /** The next clear change of the target */
  nextChange(second: number): { inS: number; targetW: number } | null {
    const from = this.targetAt(second);
    for (let s = Math.floor(second) + 1; s < this.model.totalSeconds; s++) {
      if (Math.abs(this.targetAt(s) / from - 1) > 0.08) return { inS: s - second, targetW: this.targetAt(s) };
    }
    return null;
  }

  snapshot(): RideSnapshot {
    return { second: this.clock.current().second, ridden: this.log.seconds };
  }

  // ─── From the trainer ────────────────────────────────────────────────────

  read({ watts, rpm, speedMs }: Reading): void {
    this.heardAt = this.now() / 1000;
    if (watts !== undefined) {
      this.watts = Math.max(0, watts);
      this.smoothWatts += (this.watts - this.smoothWatts) * 0.3;
    }
    if (rpm !== undefined) {
      // A single low reading is a glitch, two in a row mean that the rider stopped
      this.lowReadings = rpm < PEDALLING_RPM ? this.lowReadings + 1 : 0;
      if (this.lowReadings === 0) this.rpm = this.rpm < PEDALLING_RPM ? rpm : this.rpm + (rpm - this.rpm) * 0.6;
      else if (this.lowReadings > 1) this.rpm = 0;
    }
    if (speedMs !== undefined) {
      this.readSpeed = speedMs;
      this.gear.add(speedMs, rpm ?? this.rpm);
    }
    if (watts !== undefined) {
      this.bucket.watts += this.watts;
      this.bucket.n++;
    }
  }

  /** After a lost connection the old readings mean nothing */
  reconnected(): void {
    this.gear.restart();
    this.sent = { pct: NaN, at: -Infinity };
  }

  // ─── A few times a second ────────────────────────────────────────────────

  tick(): void {
    const now = this.now() / 1000;
    const dt = Math.min(2, now - (this.ticked ?? now));
    if (this.ticked !== undefined && dt < 0.05) return;
    this.ticked = now;
    if (!this.trainer.connected || now - this.heardAt > SILENT_S) {
      this.watts = this.smoothWatts = this.rpm = this.readSpeed = 0;
    }
    if (this.rpm >= PEDALLING_RPM) this.pedalledAt = now;
    this.runOrWait(now);

    const { state, second } = this.clock.current();
    const riding = state === "riding";
    if (riding) {
      this.record(Math.floor(now), second);
      this.talk(second);
    }
    this.drive(now, dt, riding ? this.plan(second) : null);
  }

  private runOrWait(now: number): void {
    const { state } = this.clock.current();
    if (state === "finished") {
      this.wanted = false;
    } else if (state === "riding") {
      if (!this.trainer.connected || now - this.pedalledAt > STOPPED_S) this.hold();
    } else if (this.wanted && this.trainer.connected && this.rpm >= PEDALLING_RPM) {
      if (state === "ready") this.clock.start();
      else this.clock.resume();
    }
  }

  private hold(): void {
    if (this.clock.current().state === "riding") {
      this.clock.pause();
      this.radio?.stop();
    }
  }

  private get easyWatts(): number {
    return this.athlete.CP / 2;
  }

  private drive(now: number, dt: number, plan: PlanPoint | null): void {
    // Road and target never jump, also not after a pause or a move along the course
    const road = plan?.roadPct ?? 0;
    const target = plan ? (plan.targetW * this.settings.intensityPct) / 100 : this.easyWatts;
    this.road += clamp(road - this.road, -2.5 * dt, 2.5 * dt);
    this.target *= Math.exp(clamp(Math.log(target / this.target), -0.5 * dt, 0.5 * dt));
    this.speed += (this.readSpeed - this.speed) * (1 - Math.exp(-dt / 0.8));
    this.realRatio *= Math.exp(clamp(Math.log(this.gear.value / this.realRatio), -0.03 * dt, 0.03 * dt));

    this.shifter.step(
      dt,
      {
        rpm: this.rpm,
        watts: this.smoothWatts,
        roadPct: this.road,
        targetW: this.target,
        part: plan?.part ?? -1,
        settling: plan?.settling ?? true,
      },
      this.settings.difficultyPct,
      this.settings.cadence,
    );

    if (!this.trainer.connected || now - this.sent.at < SEND_EVERY_S) return;
    const pct = slopeToSend(this.shifter.ratio, this.realRatio, feltSlope(this.road, this.settings.difficultyPct), this.speed);
    if (Math.abs(pct - this.sent.pct) < SMALLEST_CHANGE_PCT) return;
    this.sent = { pct, at: now };
    this.trainer.setSlope(pct);
  }

  private record(wallS: number, courseS: number): void {
    const { bucket } = this;
    if (bucket.second === wallS) return;
    const watts = bucket.n ? bucket.watts / bucket.n : this.watts;
    bucket.second = wallS;
    bucket.watts = bucket.n = 0;
    const last = this.log.seconds.at(-1)?.[0] ?? -Infinity;
    if (wallS > last) this.log.add([wallS, Math.round(watts), Math.round(this.rpm), Math.floor(courseS)]);
  }

  private beatAt(second: number): StoryBeat | undefined {
    return this.model.story.filter((b) => b.atS <= second).at(-1);
  }

  private talk(second: number): void {
    const beat = this.beatAt(second);
    if (beat && beat !== this.beat && second - beat.atS <= FRESH_S) {
      this.radio?.say(beat);
      const next = this.model.story[this.model.story.indexOf(beat) + 1];
      if (next) this.radio?.prepare(next);
    }
    this.beat = beat;

    this.efforts.forEach((effort, i) => {
      const left = effort.endS - second;
      if (this.shouted.has(i) || left > SHOUT_BEFORE_END_S || left < SHOUT_BEFORE_END_S - 1.5) return;
      this.shouted.add(i);
      if (this.smoothWatts < SHOUT_MIN_SHARE * this.targetAt(second)) return;
      this.radio?.effortEnding?.({
        secondsLeft: Math.round(left),
        intensity: effort.intensity,
        effortNumber: i + 1,
        featureName: this.model.features.find((f) => f.startS <= second && second < f.endS)?.name,
      });
    });
  }
}
