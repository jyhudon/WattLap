import { getRawBlueprint, loadAndRegisterBlueprint, unregisterRace } from "@wattlap/core";
import { describe, expect, it } from "vitest";
import { buildCourseModel } from "../src/index.js";
import { ATHLETES, DURATIONS, LEVELS, RACES, makeModel } from "./helpers.js";

const all = RACES.flatMap((race) =>
  LEVELS.flatMap((level) =>
    DURATIONS.flatMap((minutes) =>
      ATHLETES.map((athlete, i) => ({ name: `${race} ${level} ${minutes} rider${i}`, race, ...makeModel(race, level, minutes, 5 + i, athlete) })),
    ),
  ),
);
/** Names of the workouts that break a rule */
const breaking = (rule: (c: (typeof all)[number]) => boolean) => all.filter((c) => !rule(c)).map((c) => c.name);

describe("course", () => {
  it("has one sample per exported second, with the exported power", () => {
    expect(breaking(({ model, workout }) => {
      const power = workout.timeline.events.flatMap((e) => e.power_profile);
      return model.samples.length === power.length && model.samples.every((s, i) => s.targetW === power[i]);
    })).toEqual([]);
  });

  it("only contains ridden features, at the seconds they are ridden", () => {
    expect(breaking(({ model, workout }) => {
      let t = 0;
      const ridden = new Map<string, number[]>();
      for (const e of workout.timeline.events) {
        ridden.set(`${e.event_id}`, [t, t + e.power_profile.length]);
        t += e.power_profile.length;
      }
      return model.features.length > 0 && model.features.every((f) => {
        const span = ridden.get(f.id.slice(f.id.indexOf(":") + 1));
        return span?.[0] === f.startS && span[1] === f.endS && f.realKmStart !== undefined;
      });
    })).toEqual([]);
  });

  it("only climbs on named features", () => {
    expect(breaking(({ model }) => model.samples.every((s, i) =>
      s.gradientPct <= 0 || model.features.some((f) => f.avgGradientPct > 0 && i >= f.startS && i < f.endS),
    ))).toEqual([]);
  });

  it("never draws a finish or a crosswind sector as a climb", () => {
    const names = /finish|straight|vélodrome|plaines/i;
    const seen = all.flatMap((c) => c.model.features).filter((f) => names.test(f.name));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter((f) => f.kind === "climb" || f.avgGradientPct > 1)).toEqual([]);
  });

  it("has a continuous road and a real race km that never decreases", () => {
    expect(breaking(({ model }) => model.samples.every((s, i) => {
      const p = model.samples[i - 1];
      return !p || (Math.abs(s.heightM - p.heightM) < 1.5 && s.km >= p.km && s.realRaceKm >= p.realRaceKm);
    }) && model.samples.at(-1)!.realRaceKm === model.realRaceKm)).toEqual([]);
  });

  it("covers the whole ride with sectors", () => {
    expect(breaking(({ model }) =>
      model.sectors[0]!.startS === 0 &&
      model.sectors.at(-1)!.endS === model.totalSeconds &&
      model.sectors.every((s, i) => i === 0 || s.startS === model.sectors[i - 1]!.endS),
    )).toEqual([]);
  });

  it("does not modify the workout", () => {
    const { workout } = makeModel("strade-bianche", "L2", 90, 1);
    const before = JSON.stringify(workout);
    buildCourseModel(workout);
    expect(JSON.stringify(workout)).toBe(before);
  });
});

describe("story", () => {
  it("keeps beats 20 s apart and always ends with a finish", () => {
    expect(breaking(({ model }) =>
      model.story.every((b, i) => i === 0 || b.atS - model.story[i - 1]!.atS >= 20) &&
      model.story.every((b) => b.atS >= 0 && b.atS < model.totalSeconds && b.text.length > 0) &&
      model.story.at(-1)!.kind === "finish",
    )).toEqual([]);
  });

  it("announces a feature before it starts", () => {
    expect(breaking(({ model }) => model.story.filter((b) => b.kind === "feature_ahead").every((b) =>
      b.atS <= model.features.find((f) => f.id === b.featureId)!.startS,
    ))).toEqual([]);
  });

  it("gives no order with a fixed power or a real distance", () => {
    const orders = all.flatMap((c) => c.model.story).filter((b) => b.kind !== "history" && b.kind !== "race_action");
    expect(orders.filter((b) => /FTP|\d\s?W\b|\d\s?km\b|\d kilomet|\bkm \d/i.test(b.text)).map((b) => b.text)).toEqual([]);
  });

  it("never mentions Via Santa Caterina when it is not ridden", () => {
    const dropped = all.filter((c) => c.race === "strade-bianche" && !c.model.features.some((f) => /Caterina/.test(f.name)));
    expect(dropped.length).toBeGreaterThan(0);
    expect(dropped.flatMap((c) => c.model.story).filter((b) => /Caterina/.test(b.title + b.text))).toEqual([]);
  });
});

it("builds an uploaded race that has no notes, gradients or km", () => {
  const race = structuredClone(getRawBlueprint("tour-of-flanders")!) as Record<string, unknown> & { sectors: Array<Record<string, unknown> & { features: Array<Record<string, unknown>> }> };
  race.race_name = "Club Race";
  delete race.total_distance_km;
  for (const s of race.sectors) {
    delete s.ds_message;
    for (const f of s.features) for (const k of ["tactical_note", "historical_significance", "gradient_avg_pct", "km_in_race", "length_km"]) delete f[k];
  }
  const loaded = loadAndRegisterBlueprint(race);
  expect(loaded.ok).toBe(true);
  const { model } = makeModel("club-race", "L2", 90, 1);
  expect(model.raceName).toBe("Club Race");
  expect(model.features.length).toBeGreaterThan(5);
  expect(model.samples.every((s) => Number.isFinite(s.km) && Number.isFinite(s.heightM))).toBe(true);
  unregisterRace("club-race");
  expect(getRawBlueprint("club-race")).toBeUndefined();
});
