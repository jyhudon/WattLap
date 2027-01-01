/**
 * What the legs feel. The bike stays in one real gear; other gears are virtual and
 * are made with the slope sent to the trainer. Checked on real rides on a KICKR v6.
 */
export const WHEEL_M = 2.1;
/** Rider and bike as the trainer simulates them, not the rider's own weight */
const KG = 85;
const ROLLING = 0.004;
const AIR = 0.255;
const G = 9.81;
const MAX_SENT_PCT = 20;

export const LOWEST_RATIO = 0.75;
export const HIGHEST_RATIO = 5.49;

export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** Slope after the difficulty setting. Descents are halved again, as in Zwift. */
export const feltSlope = (pct: number, difficultyPct: number) => (pct * difficultyPct * (pct < 0 ? 0.5 : 1)) / 100;

/** Road speed (m/s) at which these watts hold on this slope */
export function speedFor(watts: number, feltPct: number): number {
  let lo = 0.3;
  let hi = 30;
  for (let i = 0; i < 30; i++) {
    const v = (lo + hi) / 2;
    if (v * (KG * G * (feltPct / 100 + ROLLING) + AIR * v * v) < watts) lo = v;
    else hi = v;
  }
  return lo;
}

/** The gear (wheel turns per pedal turn) that puts these watts at this cadence */
export const ratioFor = (watts: number, feltPct: number, rpm: number) => speedFor(watts, feltPct) / ((WHEEL_M * rpm) / 60);

/**
 * Slope to send so that the real gear feels like the virtual one at its own road speed:
 * force at the wheel = k x (weight x (slope + rolling) + air x (k x wheel speed)^2).
 * The trainer already adds rolling and air at the wheel speed; the slope makes up the rest.
 */
export function slopeToSend(ratio: number, realRatio: number, feltPct: number, wheelSpeed: number): number {
  const k = ratio / realRatio;
  const want = k * (KG * G * (feltPct / 100 + ROLLING) + AIR * (k * wheelSpeed) ** 2);
  const pct = ((want - AIR * wheelSpeed ** 2) / (KG * G) - ROLLING) * 100;
  return Math.round(clamp(pct, -MAX_SENT_PCT, MAX_SENT_PCT) * 100) / 100;
}

/**
 * Measures the bike's real gear from wheel speed and cadence. Cadence arrives later
 * than speed, so only steady riding counts.
 */
export class RealGear {
  private speeds: number[] = [];
  private ratios: number[] = [];
  private measured = false;

  constructor(public value = 1.75) {}

  /** Returns true when the value changed */
  add(speedMs: number, rpm: number): boolean {
    if (rpm < 45 || speedMs < 0.8) return false;
    this.speeds = [...this.speeds.slice(-7), speedMs];
    if (this.speeds.length < 8 || Math.max(...this.speeds) / Math.min(...this.speeds) > 1.06) {
      this.ratios = [];
      return false;
    }
    this.ratios = [...this.ratios.slice(-11), speedMs / WHEEL_M / (rpm / 60)];
    const sorted = [...this.ratios].sort((a, b) => a - b);
    const middle = sorted[sorted.length >> 1]!;
    const steady = sorted.length >= 5 && sorted.at(-2)! / sorted[1]! < 1.06;
    if (!steady || (this.measured && Math.abs(middle / this.value - 1) <= 0.08)) return false;
    this.value = Math.round(middle * 100) / 100;
    this.measured = true;
    return true;
  }

  restart(): void {
    this.speeds = [];
    this.ratios = [];
  }
}
