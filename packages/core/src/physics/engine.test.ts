import { describe, it, expect } from "vitest";
import { simulateSecond, calculateStrain, calculateWorkAllocation } from "./engine.js";
import type { FitnessSignature } from "../types/index.js";
import { TAU_BASE, TAU_MIN, TAU_SCALE, K_STRAIN_DAMPING } from "./constants.js";

// Reference athlete from spec validation rides
const athlete: FitnessSignature = { PP: 1024, HIE: 25000, CP: 305 };

describe("simulateSecond", () => {
  describe("MPA behavior", () => {
    it("MPA starts at PP when fresh (W'exp = 0)", () => {
      const result = simulateSecond(0, athlete.PP, athlete.HIE, athlete);
      expect(result.mpa).toBe(athlete.PP);
    });

    it("MPA = CP when W' fully depleted", () => {
      // W' balance = 0 means W'exp = HIE/1000 kJ
      const result = simulateSecond(athlete.CP, 0, 0, athlete);
      expect(result.mpa).toBe(athlete.CP);
    });

    it("MPA is bounded between CP and PP", () => {
      // Half depleted
      const halfBalance = athlete.HIE / 2;
      const result = simulateSecond(athlete.CP, 0, halfBalance, athlete);
      expect(result.mpa).toBeGreaterThanOrEqual(athlete.CP);
      expect(result.mpa).toBeLessThanOrEqual(athlete.PP);
    });

    it("MPA uses SQUARED (modified 3P) model, not linear", () => {
      // At 50% W' depletion:
      // Linear:   MPA = PP - (PP-CP) × 0.5  = PP - 0.5*(PP-CP) = (PP+CP)/2
      // Squared:  MPA = PP - (PP-CP) × 0.25 = PP - 0.25*(PP-CP)
      // The squared model should give HIGHER MPA at 50% depletion
      const halfBalance = athlete.HIE / 2;
      const result = simulateSecond(athlete.CP, 0, halfBalance, athlete);

      const linear_mpa = athlete.PP - (athlete.PP - athlete.CP) * 0.5;
      const squared_mpa = athlete.PP - (athlete.PP - athlete.CP) * 0.25;

      // Result should match squared, not linear
      expect(result.mpa).toBeCloseTo(squared_mpa, 0);
      expect(result.mpa).not.toBeCloseTo(linear_mpa, 0);
    });
  });

  describe("W' depletion (above CP)", () => {
    it("W' depletes linearly when power > CP", () => {
      const power = athlete.CP + 100; // 100W above CP
      const initialBalance = athlete.HIE;

      const r1 = simulateSecond(power, athlete.PP, initialBalance, athlete);
      // Should deplete by exactly 100 joules (100W × 1s)
      expect(r1.wp_balance).toBeCloseTo(initialBalance - 100, 5);

      const r2 = simulateSecond(power, r1.mpa, r1.wp_balance, athlete);
      // Another 100 joules
      expect(r2.wp_balance).toBeCloseTo(initialBalance - 200, 5);
    });

    it("W' cannot go below 0", () => {
      const result = simulateSecond(athlete.CP + 1000, 0, 50, athlete);
      expect(result.wp_balance).toBe(0);
    });

    it("W' stays constant at exactly CP", () => {
      const balance = athlete.HIE * 0.7;
      const result = simulateSecond(athlete.CP, 0, balance, athlete);
      // At exactly CP: power - CP = 0, so no depletion
      expect(result.wp_balance).toBeCloseTo(balance, 5);
    });
  });

  describe("W' recovery (below CP)", () => {
    it("W' recovers exponentially when power < CP", () => {
      const depleted_balance = athlete.HIE * 0.3; // 70% depleted
      const power = athlete.CP * 0.5; // 50% of CP

      const r1 = simulateSecond(power, 0, depleted_balance, athlete);
      expect(r1.wp_balance).toBeGreaterThan(depleted_balance);
    });

    it("W' cannot exceed HIE", () => {
      // Nearly full, small recovery
      const result = simulateSecond(0, athlete.PP, athlete.HIE - 1, athlete);
      expect(result.wp_balance).toBeLessThanOrEqual(athlete.HIE);
    });

    it("recovery tau follows (546×e^(-0.01×D_TP)+316) × TAU_SCALE", () => {
      // At 50% CP: D_TP = CP - 0.5*CP = 0.5*CP
      const power = athlete.CP * 0.5;
      const D_TP = athlete.CP - power;
      const expected_tau = (TAU_BASE * Math.exp(-0.01 * D_TP) + TAU_MIN) * TAU_SCALE;

      // With heavily depleted W', recovery rate should match tau
      const depleted_balance = 0; // Fully depleted
      const result = simulateSecond(power, athlete.CP, depleted_balance, athlete);

      // recovery_rate_kJ = ((HIE - 0) / 1000) / tau
      // new_wp_balance = 0 + recovery_rate_kJ * 1000 = HIE / tau
      const expected_recovery = athlete.HIE / expected_tau;
      expect(result.wp_balance).toBeCloseTo(expected_recovery, 1);

      // Verify tau is reasonable for this D_TP
      expect(expected_tau).toBeGreaterThan(TAU_MIN * TAU_SCALE);
      expect(expected_tau).toBeLessThan((TAU_BASE + TAU_MIN) * TAU_SCALE);
    });

    it("deeper below CP means faster recovery (lower tau)", () => {
      const depleted_balance = athlete.HIE * 0.1;

      // Recovery at 80% CP (shallow)
      const r_shallow = simulateSecond(athlete.CP * 0.8, 0, depleted_balance, athlete);
      // Recovery at 20% CP (deep)
      const r_deep = simulateSecond(athlete.CP * 0.2, 0, depleted_balance, athlete);

      // Deeper below CP → faster recovery → more W' recovered
      expect(r_deep.wp_balance).toBeGreaterThan(r_shallow.wp_balance);
    });
  });
});

describe("calculateStrain", () => {
  it("k_strain = 0 when power = 0", () => {
    const result = calculateStrain(0, athlete.PP, athlete);
    expect(result.k_strain).toBe(0);
    expect(result.strain_rate).toBe(0);
    expect(result.xss_per_second).toBe(0);
    expect(result.k_strain_fresh).toBe(0);
    expect(result.strain_rate_fresh).toBe(0);
    expect(result.xss_per_second_fresh).toBe(0);
  });

  it("k_strain_fresh bounded between 0 and 1 at all powers", () => {
    // Fresh athlete at various powers
    for (const power of [50, 200, 305, 400, 600, 900]) {
      const result = calculateStrain(power, athlete.PP, athlete);
      expect(result.k_strain_fresh).toBeGreaterThanOrEqual(0);
      expect(result.k_strain_fresh).toBeLessThanOrEqual(1);
    }
  });

  it("damped k_strain equals fresh k when MPA = PP (fresh)", () => {
    // At fresh MPA, k_full = k_fresh, so damping has no effect
    for (const power of [50, 200, 305, 400, 600, 900]) {
      const result = calculateStrain(power, athlete.PP, athlete);
      expect(result.k_strain).toBeCloseTo(result.k_strain_fresh, 10);
    }
  });

  it("damped k_strain is between fresh k and full k when fatigued", () => {
    const power = 350;
    const mpa = 500;
    const result = calculateStrain(power, mpa, athlete);

    const denom = athlete.PP - power + athlete.CP;
    const k_fresh = athlete.CP / denom;
    const k_full = (athlete.PP - mpa + athlete.CP) / denom;

    // Damped k should interpolate: k_fresh < k_damped < k_full
    expect(result.k_strain).toBeGreaterThan(k_fresh);
    expect(result.k_strain).toBeLessThan(k_full);

    // Verify the exact interpolation
    const expected = k_fresh + K_STRAIN_DAMPING * (k_full - k_fresh);
    expect(result.k_strain).toBeCloseTo(expected, 10);
  });

  it("k_strain increases as MPA drops (same power feels harder when fatigued)", () => {
    const power = 350;
    const fresh = calculateStrain(power, athlete.PP, athlete);
    const tired = calculateStrain(power, 500, athlete);

    expect(tired.k_strain).toBeGreaterThan(fresh.k_strain);
  });

  it("k_strain_fresh is independent of MPA", () => {
    const power = 350;
    const r1 = calculateStrain(power, athlete.PP, athlete);
    const r2 = calculateStrain(power, 500, athlete);
    const r3 = calculateStrain(power, athlete.CP, athlete);

    expect(r1.k_strain_fresh).toBeCloseTo(r2.k_strain_fresh, 10);
    expect(r2.k_strain_fresh).toBeCloseTo(r3.k_strain_fresh, 10);
  });

  it("strain_rate_fresh < strain_rate when fatigued (DS uses less amplification)", () => {
    const power = 350;
    const mpa = 500; // fatigued
    const result = calculateStrain(power, mpa, athlete);

    expect(result.strain_rate_fresh).toBeLessThan(result.strain_rate);
    expect(result.xss_per_second_fresh).toBeLessThan(result.xss_per_second);
  });
});

describe("calculateWorkAllocation", () => {
  it("below CP: 100% low (aerobic)", () => {
    const power = 200;
    const result = calculateWorkAllocation(power, athlete);
    expect(result.low).toBe(power);
    expect(result.high).toBe(0);
    expect(result.peak).toBe(0);
  });

  it("at CP: 100% low", () => {
    const result = calculateWorkAllocation(athlete.CP, athlete);
    expect(result.low).toBe(athlete.CP);
    expect(result.high).toBe(0);
    expect(result.peak).toBe(0);
  });

  it("above CP: sum of allocations equals power", () => {
    for (const power of [350, 500, 700, 1000]) {
      const result = calculateWorkAllocation(power, athlete);
      expect(result.low + result.high + result.peak).toBeCloseTo(power, 5);
    }
  });

  it("above CP: P_CP = CP", () => {
    const result = calculateWorkAllocation(500, athlete);
    expect(result.low).toBe(athlete.CP);
  });

  it("above CP: P_Pmax = (P-CP)²/(PP-CP)", () => {
    const power = 500;
    const expected_peak = (power - athlete.CP) ** 2 / (athlete.PP - athlete.CP);
    const result = calculateWorkAllocation(power, athlete);
    expect(result.peak).toBeCloseTo(expected_peak, 5);
  });
});

describe("XSS normalization invariant", () => {
  it("1 hour at CP (fresh) = exactly 100 XSS", () => {
    let wp_balance = athlete.HIE;
    let mpa = athlete.PP;
    let total_xss = 0;

    // Simulate 3600 seconds at exactly CP
    for (let t = 0; t < 3600; t++) {
      const step = simulateSecond(athlete.CP, mpa, wp_balance, athlete);
      mpa = step.mpa;
      wp_balance = step.wp_balance;

      const strain = calculateStrain(athlete.CP, mpa, athlete);
      const allocation = calculateWorkAllocation(athlete.CP, athlete);

      // XSS accumulation per second (all goes to low since power = CP)
      if (athlete.CP > 0) {
        const low_xss =
          (strain.strain_rate * (allocation.low / athlete.CP)) *
          (athlete.PP / (athlete.CP * athlete.CP)) *
          (100 / 3600);
        const high_xss =
          (strain.strain_rate * (allocation.high / athlete.CP)) *
          (athlete.PP / (athlete.CP * athlete.CP)) *
          (100 / 3600);
        const peak_xss =
          (strain.strain_rate * (allocation.peak / athlete.CP)) *
          (athlete.PP / (athlete.CP * athlete.CP)) *
          (100 / 3600);
        total_xss += low_xss + high_xss + peak_xss;
      }
    }

    // Must be very close to 100 XSS
    // Spec says <1% error → allow ±2 XSS
    expect(total_xss).toBeCloseTo(100, 0);
    expect(Math.abs(total_xss - 100)).toBeLessThan(2);
  });
});

describe("edge cases", () => {
  it("handles zero power gracefully", () => {
    const step = simulateSecond(0, athlete.PP, athlete.HIE, athlete);
    expect(step.mpa).toBe(athlete.PP);
    expect(step.wp_balance).toBeLessThanOrEqual(athlete.HIE);

    const strain = calculateStrain(0, step.mpa, athlete);
    expect(strain.k_strain).toBe(0);
    expect(strain.xss_per_second).toBe(0);

    const alloc = calculateWorkAllocation(0, athlete);
    expect(alloc.low).toBe(0);
    expect(alloc.high).toBe(0);
    expect(alloc.peak).toBe(0);
  });

  it("handles power = PP (maximum output)", () => {
    const step = simulateSecond(athlete.PP, athlete.PP, athlete.HIE, athlete);
    // Depletes (PP - CP) joules
    expect(step.wp_balance).toBeCloseTo(athlete.HIE - (athlete.PP - athlete.CP), 5);
  });

  it("handles power > PP (theoretical overshoot)", () => {
    const power = athlete.PP + 100;
    const step = simulateSecond(power, athlete.PP, athlete.HIE, athlete);
    expect(step.wp_balance).toBeLessThan(athlete.HIE);
    expect(step.mpa).toBeGreaterThanOrEqual(athlete.CP);
    expect(step.mpa).toBeLessThanOrEqual(athlete.PP);
  });
});
