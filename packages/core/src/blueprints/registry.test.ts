import { describe, it, expect } from "vitest";
import { getRaceConfig, listRaces } from "./registry.js";
import { validateRawBlueprint } from "./raw-blueprint-schema.js";
import type { RawRaceBlueprint } from "./raw-blueprint-schema.js";
import amstelGoldRace from "./data/amstel-gold-race.json" with { type: "json" };

describe("Built-in races", () => {
  it("offers all four built-in races", () => {
    const ids = listRaces().filter((r) => r.builtIn).map((r) => r.id);
    expect(ids).toEqual([
      "amstel-gold-race",
      "paris-roubaix",
      "strade-bianche",
      "tour-of-flanders",
    ]);
  });
});

describe("Amstel Gold Race blueprint", () => {
  it("is valid and its sector shares sum to 1", () => {
    const result = validateRawBlueprint(amstelGoldRace as unknown as RawRaceBlueprint);
    expect(result.valid).toBe(true);
    const total = amstelGoldRace.sectors.reduce((sum, s) => sum + s.race_proportion, 0);
    expect(total).toBeCloseTo(1, 6);
  });

  it("lists features in course order, inside their sector", () => {
    let previousKm = -1;
    for (const sector of amstelGoldRace.sectors) {
      for (const feature of sector.features) {
        expect(feature.km_in_race).toBeGreaterThan(previousKm);
        expect(feature.km_in_race).toBeGreaterThanOrEqual(sector.km_start);
        expect(feature.km_in_race).toBeLessThanOrEqual(sector.km_end);
        previousKm = feature.km_in_race;
      }
    }
  });

  it("finishes over Keutenberg, Cauberg, Geulhemmerberg and Bemelerberg", () => {
    const config = getRaceConfig("amstel-gold-race")!;
    const names = config.sectors.at(-1)!.climbs.map((c) => c.name.split(" — ")[0]);
    expect(names).toEqual([
      "Keutenberg",
      "Cauberg",
      "Geulhemmerberg",
      "Bemelerberg",
      "Finishing Straight",
    ]);
  });
});
