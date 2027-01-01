/** A rider on a smart trainer, simulated with the force model measured on real rides. */
import { LiveRide, type EffortEnding, type RideRadio, type RideSettings, type RideSnapshot } from "../src/index.js";
import type { CourseModel, StoryBeat } from "@wattlap/course-model";
import type { FitnessSignature } from "@wattlap/core";

const REAL = 1.75;
const TURN_M = 2.1;
const FLYWHEEL_KG = 60;
const DT = 0.05;

export interface Second {
  courseS: number;
  rpm: number;
  watts: number;
  targetW: number;
  roadPct: number;
  /** Change of the force on the pedals in this second, % */
  jolt: number;
}
/** Watts the rider tries to make. 0 is not pedalling. */
export type Legs = (targetW: number, courseS: number, wallS: number) => number;

export class Session {
  ms = 1_800_000_000_000;
  slopes: number[] = [];
  said: Array<{ beat: StoryBeat; atS: number }> = [];
  shouts: Array<EffortEnding & { atS: number }> = [];
  stops = 0;
  seconds: Second[] = [];
  trainer = { connected: true, setSlope: (pct: number) => void this.slopes.push((this.slope = pct)) };
  ride: LiveRide;
  private slope = 0;
  private felt = 0;
  private v = 4.5;
  private p = 0;
  private need = 0;
  private r = 7;

  constructor(
    private model: CourseModel,
    athlete: FitnessSignature,
    settings: Partial<RideSettings> = {},
    saved?: RideSnapshot,
  ) {
    const all = { cadence: { low: 75, high: 90 }, difficultyPct: 75, intensityPct: 100, ...settings };
    this.ride = new LiveRide(model, athlete, this.trainer, all, saved, () => this.ms);
    const at = () => this.ride.current().second;
    const radio: RideRadio = {
      say: (beat) => this.said.push({ beat, atS: at() }),
      prepare: () => {},
      stop: () => void this.stops++,
      effortEnding: (e) => this.shouts.push({ ...e, atS: at() }),
    };
    this.ride.radio = radio;
  }

  private noise() {
    this.r = (this.r * 16807) % 2147483647;
    return (this.r / 2147483647) * 2 - 1;
  }

  /** Rides for some wall seconds, or until the race is over */
  go(legs: Legs, seconds = Infinity): void {
    for (let s = 0; s < seconds && this.ride.current().state !== "finished"; s++) {
      for (let i = 0; i < 20; i++) {
        const { second } = this.ride.current();
        const want = legs(this.ride.targetAt(second), second, s);
        const turn = (this.v / TURN_M / REAL) * 2 * Math.PI;
        this.p += ((want * (1 + 0.03 * this.noise()) - this.p) * DT) / (want ? 2 : 0.3);
        const torque = Math.min(85, this.p / Math.max(0.5, turn));
        this.felt += ((this.slope - this.felt) * DT) / 0.6;
        const drag = 85 * 9.81 * (this.felt / 100 + 0.004) + 0.255 * this.v ** 2;
        this.v = Math.max(0.2, this.v + (((torque * 2 * Math.PI) / REAL / TURN_M - drag) / FLYWHEEL_KG) * DT);
        this.ms += DT * 1000;
        if (i === 0 && this.trainer.connected) {
          const rpm = want ? (this.v / TURN_M / REAL) * 60 : 0;
          this.ride.read({ watts: torque * turn, rpm, speedMs: this.v * (1 + 0.004 * this.noise()) });
          if (this.ride.current().state === "riding") {
            const need = Math.max(5, (drag * REAL * TURN_M) / 2 / Math.PI);
            const jolt = this.need ? Math.abs(need / this.need - 1) * 100 : 0;
            this.need = need;
            const targetW = this.ride.targetAt(second);
            const { gradientPct } = this.model.samples[Math.min(this.model.totalSeconds - 1, Math.floor(second))]!;
            this.seconds.push({ courseS: second, rpm, watts: torque * turn, targetW, roadPct: gradientPct, jolt });
          }
        }
        if (i % 5 === 0) this.ride.tick();
      }
    }
  }
}
