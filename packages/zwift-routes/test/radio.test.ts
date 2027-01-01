import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allRouteLines, courseLines, raceLine, generateRouteWorkout, RouteRadio, RouteRide, type RadioMessage, type RaceNow, type RouteCourse, type RouteWorkout } from "../src/index.js";

const athlete = { PP: 1050, HIE: 21_000, CP: 280 };

function course(parts: Array<[km: number, gradePct: number]>, extra: Partial<RouteCourse> = {}): RouteCourse {
  const altitude_m = [50];
  for (const [km, grade] of parts) for (let i = 0; i < km * 50; i++) altitude_m.push(altitude_m.at(-1)! + grade * 0.2);
  return { name: "Test route", is_lap: false, profile: { step_m: 20, altitude_m }, ...extra };
}
const island = course([[6, 0], [1.5, 6], [2, -4], [7, 0.2], [3, 7], [4, -5], [8, 0], [1.2, 8], [1.5, -6], [5, 0]], {
  features: [
    { id: "wall", type: "climb", name: "The Wall KOM", from_km: 6, to_km: 7.5 },
    { id: "dash", type: "sprint", name: "Harbour Dash Rev.", from_km: 12, to_km: 12.3 },
  ],
  surfaces: [{ from_km: 26, to_km: 28, type: "gravel" }],
  story: { premise: "The Norwegian wants this one.", lines: [{ at_km: 14, text: "Only here." }] },
  radio: { other_ways: { "Only here.": ["Just here."] } },
});
const make = (seed = 3) => generateRouteWorkout(island, { athlete, level: "L2", seed });

interface Heard extends RadioMessage {
  t: number;
  km: number;
}

/** Rides at the planned speed with this part of the target power */
function listen(w: RouteWorkout, power: (t: number) => number | undefined, heard: string[] = [], fromS = 0) {
  const ride = new RouteRide(w, athlete);
  const radio = new RouteRadio(w, athlete, { heard });
  const said: Heard[] = [];
  const races: RaceNow[] = [];
  for (let t = fromS; t < w.samples.length + 40; t++) {
    const s = w.samples[Math.min(t, w.samples.length - 1)]!;
    const before = w.samples[Math.max(0, Math.min(t, w.samples.length - 1) - 1)]!;
    const part = power(t);
    const view = ride.take({ distanceKm: s.km, speedKmh: (s.km - before.km) * 3600, power: part === undefined ? undefined : Math.round(s.targetW * part + Math.sin(t) * 6) }, 1);
    if (!view) continue;
    const message = radio.take(view, 1);
    if (message) said.push({ ...message, t, km: view.km });
    races.push(radio.situation);
  }
  return { said, races, used: radio.used };
}
const talkS = (m: RadioMessage) => 1 + m.sentences.reduce((sum, s) => sum + 0.6 + s.length / 17, 0);

describe("the radio on a Zwift route", () => {
  it("keeps a steady flow and never talks over itself", () => {
    for (const seed of [1, 2, 3]) {
      const { said } = listen(make(seed), () => 1);
      said.slice(1).forEach((m, i) => {
        expect(m.t - said[i]!.t, m.text).toBeLessThan(110);
        if (!m.urgent) expect(m.t - said[i]!.t, m.text).toBeGreaterThan(talkS(said[i]!));
      });
    }
  });

  it("talks about the road where it is", () => {
    const { said } = listen(make(), () => 1);
    const at = (test: RegExp) => said.find((m) => test.test(m.text))?.km;
    expect(at(/The Wall/)).toBeGreaterThan(4.5);
    expect(at(/The Wall/)).toBeLessThan(6);
    expect(at(/Harbour Dash/)).toBeLessThan(12);
    expect(at(/Gravel coming|Dirt road ahead|leave the tarmac/)).toBeLessThan(26);
    expect(at(/tarmac\. Feel|End of the gravel|Smooth road again/)).toBeCloseTo(28, 0);
    expect(at(/(Only|Just) here\./)).toBeCloseTo(14, 0);
  });

  it("shouts once, in the last ten seconds of each effort above 110%", () => {
    const w = make();
    const { said } = listen(w, () => 1);
    const hard = w.steps.filter((s) => s.watts > athlete.CP * 1.1 && (s.kind === "climb" || s.kind === "attack") && s.seconds > 20);
    const shouts = said.filter((m) => m.kind === "shout");
    expect(shouts.length).toBe(hard.length);
    for (const s of hard) expect(shouts.some((m) => m.km < s.toKm && m.km > s.toKm - 0.2)).toBe(true);
  });

  it("does not shout at a rider who has given up the effort", () =>
    expect(listen(make(), () => 0.6).said.filter((m) => m.kind === "shout")).toHaveLength(0));

  it("lets the ride decide the race", () => {
    for (const seed of [1, 2, 3, 4]) {
      const good = listen(make(seed), () => 1);
      const weak = listen(make(seed), () => 0.85);
      const ahead = (r: typeof good) => r.races.reduce((sum, x) => sum + x.aheadS, 0);
      expect(ahead(weak)).toBeGreaterThan(ahead(good) * 1.3);
      expect(good.said.at(-1)!.text).toMatch(/You win|It's yours|Yes!|Second/);
      expect(weak.said.at(-1)!.text).toMatch(/break stayed away|held on|too strong|Not today/);
    }
  });

  it("says something about fading, and about coming back", () => {
    const { said } = listen(make(), (t) => (t % 900 < 120 ? 0.78 : 1));
    expect(said.filter((m) => m.kind === "you").length).toBeGreaterThan(listen(make(), () => 1).said.filter((m) => m.kind === "you").length);
  });

  it("does not judge a power it can't read", () =>
    expect(listen(make(), () => undefined).said.filter((m) => m.kind === "you" && !/legs|tank|target/i.test(m.text))).toHaveLength(0));

  it("starts in the middle of a route without telling what was passed", () => {
    const w = make();
    const { said } = listen(w, () => 1, [], w.samples.findIndex((s) => s.km > 15));
    expect(said.filter((m) => m.t < w.samples.findIndex((s) => s.km > 15) + 60).length).toBeLessThan(4);
    expect(said.some((m) => /The Wall|Harbour/.test(m.text))).toBe(false);
    expect(said.some((m) => /gone clear|up the road/.test(m.text))).toBe(false);
  });

  it("says other things on the next ride", () => {
    const first = listen(make(1), () => 1);
    const next = listen(make(2), () => 1, first.used);
    const before = new Set(first.said.map((m) => m.text));
    expect(next.said.filter((m) => before.has(m.text)).length / next.said.length).toBeLessThan(0.35);
  });

  it("is silent, but not blank, where a recording is missing", () => {
    const w = make();
    const radio = new RouteRadio(w, athlete, { recorded: (s) => !/The Wall|Norwegian|here/.test(s) });
    const ride = new RouteRide(w, athlete);
    const said = w.samples.flatMap((s) => radio.take(ride.take({ distanceKm: s.km, speedKmh: 30, power: s.targetW }, 1)!, 1) ?? []);
    expect(said.find((m) => /(Only|Just) here/.test(m.text))!.sentences).toEqual([]);
    expect(said.some((m) => /The Wall/.test(m.text))).toBe(false);
  });
});

describe("recordings", () => {
  const { director } = JSON.parse(readFileSync(new URL("../../../apps/web/src/modules/course-view/radio-clips.json", import.meta.url), "utf8")) as { director: Record<string, string> };

  it("exist for everything that can be said on any route", () => expect(allRouteLines().filter((l) => !director[l])).toEqual([]));

  it("are only missing for what the course adds", () => {
    const known = new Set([...Object.keys(director), ...allRouteLines(), ...courseLines(island)]);
    for (const seed of [5, 6, 7])
      for (const part of [1, 0.85, 1.1]) for (const m of listen(make(seed), () => part).said) for (const s of m.sentences) expect(known.has(s), s).toBe(true);
  });
});

describe("the race situation", () => {
  it("shows the same gaps as the radio talks about, with you always on the line", () => {
    for (const part of [1, 0.85, 1.08]) {
      const phases = new Set<string>();
      for (const race of listen(make(2), () => part).races) {
        const { headline, groups } = raceLine(race);
        phases.add(race.phase);
        expect(headline).not.toMatch(/undefined|NaN/);
        expect(groups.filter((g) => g.id === "you")).toHaveLength(1);
        expect(groups.map((g) => g.aheadS)).toEqual(groups.map((g) => g.aheadS).sort((a, b) => a - b));
        const other = groups.find((g) => g.id !== "you");
        expect(!!other).toBe(["break", "behind", "away"].includes(race.phase));
        if (race.phase === "break") expect(other!.aheadS).toBe(race.aheadS);
      }
      expect(phases.has("finished")).toBe(true);
    }
  });

  it("counts down to each effort and to its end", () => {
    const w = make();
    const ride = new RouteRide(w, athlete);
    w.samples.forEach((s, t) => {
      const v = ride.take({ distanceKm: Math.floor(s.km * 10) / 10, speedKmh: (s.km - (w.samples[t - 1]?.km ?? 0)) * 3600, power: s.targetW }, 1)!;
      if (!v.effort) return expect(w.steps.every((x) => x.kind === "road" || x.toKm <= v.km + 0.01) || v.done).toBe(true);
      expect(v.effort.active).toBe(v.step.kind !== "road");
      const edge = v.effort.active ? v.effort.step.toKm : v.effort.step.fromKm;
      const real = w.samples.findIndex((x) => x.km >= edge) - t;
      expect(Math.abs(v.effort.inS - real)).toBeLessThan(Math.max(8, real * 0.15));
    });
  });
});
