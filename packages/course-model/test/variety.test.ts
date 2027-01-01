import { getRawBlueprint } from "@wattlap/core";
import { describe, expect, it } from "vitest";
import { buildCourseModel, hardEfforts, ShoutDeck, SHOUTS } from "../src/index.js";
import { fitToRide } from "../src/build-story.js";
import { NOTE_VARIANTS } from "../src/note-variants.js";
import { seeded } from "../src/race-story.js";
import { LEVELS, makeWorkout, RACES } from "./helpers.js";

const watts = (...parts: Array<[number, number]>) => parts.flatMap(([w, s]) => Array(s).fill({ targetW: w }));

describe("hard efforts", () => {
  it("takes what is above 110% of threshold, bridges short dips and leaves out short ones", () => {
    const samples = watts([100, 10], [300, 20], [100, 2], [300, 10], [100, 30], [300, 11], [100, 5], [220, 60]);
    expect(hardEfforts(samples, 200)).toEqual([{ startS: 10, endS: 42, intensity: expect.closeTo(1.4375, 3) }]);
  });
});

describe("shouts", () => {
  it("do not come back before the list is used up", () => {
    const deck = new ShoutDeck(seeded(3));
    const said = Array.from({ length: 18 }, () => deck.next(1.2));
    expect(new Set(said).size).toBe(18);
    expect(said.every((s) => SHOUTS.includes(s))).toBe(true);
  });
});

describe("variety", () => {
  it("every other version belongs to a real note and is true on any ride", () => {
    const names = new Set(
      RACES.flatMap((r) => getRawBlueprint(r)!.sectors.flatMap((s) => [s.name, ...(s.features ?? []).map((f) => f.name)])),
    );
    for (const [name, ways] of Object.entries(NOTE_VARIANTS)) {
      expect(names.has(name), name).toBe(true);
      for (const way of ways) expect(fitToRide(way, new Set())).toBe(way);
    }
  });

  it("another ride of the same race sounds different", () => {
    const shares = RACES.flatMap((race) =>
      LEVELS.map((level) => {
        const workout = makeWorkout(race, level, 90, 5);
        let [same, all] = [0, 0];
        for (let i = 0; i < 8; i++) {
          const texts = (storySeed: number) => buildCourseModel({ ...workout, storySeed }).story.map((b) => b.text);
          const first = new Set(texts(1000 + i * 9973));
          const second = texts(5000 + i * 7727);
          same += second.filter((t) => first.has(t)).length;
          all += second.length;
        }
        return same / all;
      }),
    );
    const average = shares.reduce((a, b) => a + b) / shares.length;
    console.log("same message in the next ride:", Math.round(average * 100) + "%", shares.map((s) => Math.round(s * 100)).join(" "));
    expect(average).toBeLessThan(0.35);
  });
});
