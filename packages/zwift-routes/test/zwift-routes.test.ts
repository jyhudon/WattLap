import { describe, expect, it } from "vitest";
import { generateRouteWorkout, LiveReserve, Odometer, RouteRide, type Level, type RouteCourse } from "../src/index.js";

const athlete = { PP: 1050, HIE: 21_000, CP: 280 };

/** An invented road: gradients in percent, each for a number of kilometres */
function course(parts: Array<[km: number, gradePct: number]>, extra: Partial<RouteCourse> = {}): RouteCourse {
  const altitude_m = [50];
  for (const [km, grade] of parts) for (let i = 0; i < km * 50; i++) altitude_m.push(altitude_m.at(-1)! + grade * 0.2);
  return { name: "Test route", is_lap: false, profile: { step_m: 20, altitude_m }, ...extra };
}
const hilly = course([[5, 0], [1.2, 6], [1.2, -6], [6, 0.3], [3, 7], [3, -7], [4, 0]], {
  is_lap: true,
  features: [
    { id: "wall", type: "climb", name: "The Wall", from_km: 5, to_km: 6.2 },
    { id: "dash", type: "sprint", name: "Harbour Dash", from_km: 9, to_km: 9.3 },
  ],
  story: { premise: "A test race.", lines: [{ feature_id: "wall", before_km: 0.4, text: "Here it comes.", lap: "every" }, { at_km: 8, text: "Only once." }] },
});
const flat = course([[25, 0]]);
const make = (c: RouteCourse, level: Level = "L2", laps = 1, seed = 3) => generateRouteWorkout(c, { athlete, level, laps, seed });

describe("generateRouteWorkout", () => {
  for (const [name, c] of [["hilly", hilly], ["flat", flat], ["one long climb", course([[2, 0], [12, 8]])], ["very short", course([[3, 0]])]] as const)
    it(`covers the whole ${name} route without gaps`, () => {
      for (const level of ["L1", "L2", "L3"] as const) {
        const w = make(c, level);
        expect(w.steps[0]!.fromKm).toBe(0);
        expect(w.steps.at(-1)!.toKm).toBeCloseTo(w.km, 6);
        w.steps.forEach((s, i) => {
          expect(s.toKm).toBeGreaterThan(s.fromKm);
          if (i) expect(s.fromKm).toBeCloseTo(w.steps[i - 1]!.toKm, 6);
        });
        expect(w.lowestReserve).toBeGreaterThan(0.1);
      }
    });

  it("starts the climb target at the foot of the climb and uses its name", () => {
    const wall = make(hilly).steps.find((s) => s.label === "The Wall")!;
    expect(wall.kind).toBe("climb");
    expect(Math.abs(wall.fromKm - 5)).toBeLessThan(0.05);
    expect(wall.watts).toBeGreaterThan(athlete.CP);
  });

  it("gets harder with each level", () => {
    const [a, b, c] = (["L1", "L2", "L3"] as const).map((l) => make(hilly, l).xss.total);
    expect(a!).toBeLessThan(b!);
    expect(b!).toBeLessThan(c!);
  });

  it("puts attacks on a flat route", () => expect(make(flat).steps.filter((s) => s.kind === "attack").length).toBeGreaterThan(1));

  it("repeats a lap route, and only a lap route", () => {
    const w = make(hilly, "L2", 2);
    expect(w.km).toBeCloseTo(2 * make(hilly).km, 3);
    expect(w.steps.filter((s) => s.label === "The Wall")).toHaveLength(2);
    expect(w.story.filter((b) => b.text === "Here it comes.")).toHaveLength(2);
    expect(w.story.filter((b) => b.text === "Only once.")).toHaveLength(1);
    expect(make(flat, "L2", 3).laps).toBe(1);
  });

  it("is the same for the same seed", () => expect(make(hilly)).toEqual(make(hilly)));
  it("works without features, surfaces and story", () => expect(make(course([[8, 0], [2, 6], [5, 0]])).steps.some((s) => s.kind === "climb")).toBe(true));
  it("is slower on dirt", () =>
    expect(make({ ...flat, surfaces: [{ from_km: 5, to_km: 15, type: "dirt" }] }).seconds).toBeGreaterThan(make(flat).seconds));
});

describe("riding with the guide", () => {
  it("changes targets at the right place with missed and wrong readings", () => {
    const w = make(hilly);
    const ride = new RouteRide(w, athlete);
    let seed = 7;
    const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let worst = 0;
    let last = -1;
    w.samples.forEach((s, t) => {
      const speed = Math.round((s.km - (w.samples[t - 1]?.km ?? 0)) * 3600);
      const lost = (t > 900 && t < 925) || chance() < 0.1;
      const shown = Math.floor(s.km * 10) / 10 + (chance() < 0.02 ? 8 : 0);
      const v = ride.take(lost ? {} : { distanceKm: shown, speedKmh: speed, power: s.targetW }, 1);
      if (!v) return;
      if (v.index !== last && last >= 0 && !v.done) worst = Math.max(worst, Math.abs(s.km - v.step.fromKm));
      last = v.index;
    });
    expect(worst).toBeLessThan(0.13);
  });

  it("lowers the target when a climb takes too long, and not when it goes to plan", () => {
    const step = { fromKm: 0, toKm: 2, watts: 330, kind: "climb" as const, label: "x", seconds: 300 };
    const live = new LiveReserve(athlete);
    expect(live.target(step, 300)).toBe(330);
    live.ride(330, 280);
    expect(live.target(step, 20)).toBe(330);
    expect(live.target(step, 400)).toBeLessThan(310);
    expect(live.target(step, 400)).toBeGreaterThanOrEqual(athlete.CP);
  });

  it("lowers the target on a real ride that is much slower than planned", () => {
    const w = make(course([[4, 0], [4, 7], [2, 0]]), "L3");
    const climb = w.steps.find((s) => s.kind === "climb")!;
    const run = (slower: number) => {
      const ride = new RouteRide(w, athlete);
      let eased = 0;
      for (const s of w.samples)
        for (let i = 0; i < (s.km > climb.fromKm && s.km < climb.toKm ? slower : 1); i++) if (ride.take({ distanceKm: Math.floor(s.km * 10) / 10, speedKmh: 0, power: s.targetW }, 1)?.eased) eased++;
      return eased;
    };
    expect(run(1)).toBe(0);
    expect(run(2)).toBeGreaterThan(60);
  });

  it("stays within 15 m of the rider, although Zwift cuts its distance off", () => {
    for (const start of [5, 5.03, 5.06, 5.09]) {
      const o = new Odometer();
      let worst = 0;
      for (let t = 0; t < 300; t++) {
        const km = start + t * 0.009;
        // Read half a second late
        const at = o.update(Math.floor((km - 0.0045) * 10 + 1e-6) / 10, 32.4, 1)!;
        if (t > 15) worst = Math.max(worst, Math.abs(at - km));
      }
      expect(worst).toBeLessThan(0.015);
    }
  });

  it("believes a far distance only after several readings", () => {
    const o = new Odometer();
    o.update(5, 36, 1);
    expect(o.update(9, 36, 1)!).toBeCloseTo(5, 0);
    for (let i = 0; i < 5; i++) o.update(9, 36, 1);
    expect(o.update(9, 36, 1)!).toBeCloseTo(9, 0);
  });

  it("can be told that the rider is at the start line", () => {
    const ride = new RouteRide(make(flat), athlete);
    ride.take({ distanceKm: 2.3, speedKmh: 30 }, 1);
    expect(ride.atStart()!.km).toBe(0);
    expect(ride.take({ distanceKm: 2.4, speedKmh: 30 }, 12)!.km).toBeCloseTo(0.1, 1);
  });
});
