/**
 * Automatic gears without steps.
 *
 * ERG mode holds the watts by making the pedals heavier as the cadence drops. Here the legs
 * make the watts and the gear only looks after the cadence, so a tired rider gets relief.
 * - Home is the gear that puts the target watts at the middle of the rider's range,
 *   lower on climbs and a little higher on descents.
 * - Inside the range nothing moves. Outside it the gear waits: the further out, the shorter.
 * - Then it glides to the gear that suits what the rider does. Watts far above the target
 *   are followed only halfway, and when that effort ends the gear goes home at once.
 * - Each new part starts from home. Only a tired rider keeps half of the relief.
 */
import { clamp, feltSlope, HIGHEST_RATIO, LOWEST_RATIO, ratioFor } from "./road-feel.js";

export interface CadenceRange {
  low: number;
  high: number;
}
export const DEFAULT_CADENCE: CadenceRange = { low: 75, high: 90 };

export interface ShifterInput {
  rpm: number;
  watts: number;
  roadPct: number;
  targetW: number;
  /** Goes up at the start of each part of the workout */
  part: number;
  /** The road or the target is still changing */
  settling: boolean;
}

const HARD = 1.2;

/** Cadence aimed for: 7 rpm lower on climbs of 6% and more, 3 rpm higher on a 2% descent */
export const aimFor = (pct: number, range: CadenceRange) =>
  (range.low + range.high) / 2 + (pct < 0 ? 1.5 * Math.min(2, -pct) : (-7 / 6) * Math.min(6, pct));

export class Shifter {
  ratio = 2.4;
  /** Number of corrections, for the ride log and tests */
  moves = 0;
  // Logarithms: how far the gear is from home, and where it is gliding to
  private off = 0;
  private goal = 0;
  private speed = 0;
  private top = 0.05;
  private out = 0;
  private rest = 0;
  private over = 0;
  private surge = false;
  private part?: number;

  step(dt: number, now: ShifterInput, difficultyPct: number, range: CadenceRange): void {
    const { rpm, watts, roadPct, targetW } = now;
    if (now.part !== this.part) {
      this.part = now.part;
      this.goal = Math.min(0, this.goal) / 2;
      this.top = 0.05;
      this.out = 0;
      this.surge = false;
    }
    const aim = aimFor(roadPct, range);
    const felt = feltSlope(roadPct, difficultyPct);
    const home = ratioFor(targetW, felt, aim);

    // Below 30 rpm the rider is coasting or stopping
    if (rpm >= 30) {
      const half = Math.max(6, (range.high - range.low) / 2);
      const lowest = Math.min(60, range.low - 8);
      const highest = Math.max(95, range.high + 8);
      const low = Math.max(lowest, aim - half);
      const high = Math.min(highest, aim + half);
      const far = rpm < lowest || rpm > highest;
      const hard = watts > HARD * targetW;
      this.over = this.surge && !hard ? this.over + dt : 0;
      if (this.over >= 1) {
        this.surge = false;
        this.glide(0, 0.08);
      } else if (this.rest > 0) {
        this.rest -= dt;
      } else {
        const beyond = rpm < low ? low - rpm : rpm > high ? rpm - high : 0;
        if (!beyond || (now.settling && !far)) this.out = Math.max(0, this.out - 10 * dt);
        else this.out += dt * Math.max(beyond, far ? 20 : 0);
        // Spinning up for an effort is the rider's choice: wait longer
        if (this.out >= (hard && !far ? 100 : 40)) {
          const follow = clamp(hard ? Math.sqrt(watts * targetW) : watts, 40, 1500);
          const suits = Math.log(ratioFor(follow, felt, aim) / this.ratio);
          const by = rpm < low ? clamp(suits, -0.5, -0.04) : clamp(suits, 0.04, 0.5);
          this.surge = hard && by > 0;
          this.glide(this.off + by, far ? 0.05 : 0.035);
        }
      }
    }

    // Glide with a soft start and a soft stop
    const wish = clamp((this.goal - this.off) / 1.5, -this.top, this.top);
    this.speed += (wish - this.speed) * (1 - Math.exp(-dt / 0.6));
    this.off += this.speed * dt;
    this.ratio = clamp(home * Math.exp(this.off), LOWEST_RATIO, HIGHEST_RATIO);
  }

  private glide(goal: number, top: number): void {
    this.goal = goal;
    this.top = top;
    this.out = 0;
    this.rest = 3;
    this.moves++;
  }
}
