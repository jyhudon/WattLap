/** What was really ridden, one entry per second, with its strain by WattLap's own engine. */
import { calculateStrain, calculateWorkAllocation, simulateSecond, type FitnessSignature } from "@wattlap/core";

/** Wall time (s since 1970), watts, cadence, course second */
export type RideSecond = [timeS: number, watts: number, rpm: number, courseS: number];

export interface Strain {
  total: number;
  low: number;
  high: number;
  peak: number;
}

/** Same sums as the optimizer's, for watts that were ridden instead of planned */
export class StrainMeter {
  xss: Strain = { total: 0, low: 0, high: 0, peak: 0 };
  mpa: number;
  private balance: number;

  constructor(private readonly athlete: FitnessSignature) {
    this.mpa = athlete.PP;
    this.balance = athlete.HIE;
  }

  add(watts: number): void {
    const step = simulateSecond(watts, this.mpa, this.balance, this.athlete);
    this.mpa = step.mpa;
    this.balance = step.wp_balance;
    if (watts <= 0) return;
    const { xss_per_second } = calculateStrain(watts, step.mpa, this.athlete);
    const share = calculateWorkAllocation(watts, this.athlete);
    this.xss.total += xss_per_second;
    for (const k of ["low", "high", "peak"] as const) this.xss[k] += (xss_per_second * share[k]) / watts;
  }

  /** Share of the reserve between threshold and peak power, 0 to 100 */
  get reservePct(): number {
    const { PP, CP } = this.athlete;
    return Math.round((100 * (this.mpa - CP)) / (PP - CP));
  }
}

/** Planned strain at the end of each course second */
export function plannedStrain(targets: number[], athlete: FitnessSignature): number[] {
  const meter = new StrainMeter(athlete);
  return targets.map((w) => {
    meter.add(w);
    return meter.xss.total;
  });
}

export class RideLog {
  readonly strain: StrainMeter;
  readonly seconds: RideSecond[] = [];
  private work = 0;

  constructor(athlete: FitnessSignature, ridden: RideSecond[] = []) {
    this.strain = new StrainMeter(athlete);
    for (const s of ridden) this.add(s);
  }

  add(second: RideSecond): void {
    const before = this.seconds.at(-1)?.[0];
    // Strength also comes back during a pause
    for (let t = Math.min(3600, second[0] - (before ?? second[0]) - 1); t > 0; t--) this.strain.add(0);
    this.strain.add(second[1]);
    this.work += second[1];
    this.seconds.push(second);
  }

  get averageWatts(): number {
    return this.seconds.length ? this.work / this.seconds.length : 0;
  }
}
