/**
 * Seeded pseudo-random number generator (LCG — Linear Congruential Generator).
 * Deterministic: same seed produces same sequence.
 * Source: Spec Section 9, Step 1 — Seeded RNG Design
 */
export class SeededRng {
  private seed: number;

  constructor(seed: number) {
    this.seed = seed >>> 0; // unsigned 32-bit
  }

  /** Returns a float in [0, 1). */
  next(): number {
    // LCG parameters from Numerical Recipes
    this.seed = ((this.seed * 1664525 + 1013904223) >>> 0);
    return this.seed / 0x100000000;
  }

  /** Returns an integer in [min, max] (inclusive). */
  nextInt(min: number, max: number): number {
    return Math.floor(min + this.next() * (max - min + 1));
  }

  /** Fisher-Yates shuffle using this RNG. */
  shuffle<T>(array: readonly T[]): T[] {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = this.nextInt(0, i);
      [shuffled[i]!, shuffled[j]!] = [shuffled[j]!, shuffled[i]!];
    }
    return shuffled;
  }
}
