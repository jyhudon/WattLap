import { describe, expect, it } from "vitest";
import { buildCourseModel } from "../src/index.js";
import { findEfforts, gapWords, planRace, type RaceStory } from "../src/race-story.js";
import { spokenName } from "../src/radio-lines.js";
import { ATHLETES, LEVELS, makeWorkout, RACES } from "./helpers.js";

const SEEDS = Array.from({ length: 12 }, (_, i) => 1 + i * 7919);
const rides = RACES.flatMap((race) =>
  LEVELS.flatMap((level) =>
    [60, 90, 120, 180].flatMap((minutes) => {
      const workout = makeWorkout(race, level, minutes, 11);
      return SEEDS.map((storySeed) => {
        const model = buildCourseModel({ ...workout, storySeed });
        const cp = ATHLETES[0]!.CP;
        return {
          name: `${race} ${level} ${minutes} story${storySeed}`,
          model,
          efforts: findEfforts(model.samples, cp),
          race: planRace(model.samples, model.features, cp, storySeed, spokenName) as RaceStory,
        };
      });
    }),
  ),
);
const breaking = (rule: (r: (typeof rides)[number]) => boolean) => rides.filter((r) => !rule(r)).map((r) => r.name);

describe("race story", () => {
  it("exists for every ride, and all four endings occur", () => {
    expect(breaking((r) => r.race !== undefined)).toEqual([]);
    expect([...new Set(rides.map((r) => r.race.ending))].sort()).toEqual(["chase", "solo", "sprint", "survivor"]);
  });

  it("tells the same race again for the same seed, and another for a new one", () => {
    const workout = makeWorkout("tour-of-flanders", "L2", 90, 1);
    const tell = (storySeed: number) => buildCourseModel({ ...workout, storySeed }).story.filter((b) => b.kind === "race").map((b) => b.text);
    expect(tell(7)).toEqual(tell(7));
    const [a, b] = [tell(7), new Set(tell(8))];
    expect(a.filter((t) => b.has(t)).length / a.length).toBeLessThan(0.5);
  });

  it("is never silent for more than three minutes", () => {
    expect(breaking(({ model: { story } }) => story.every((b, i) => b.atS - (story[i - 1]?.atS ?? 0) <= 181))).toEqual([]);
  });

  it("turns on hard efforts", () => {
    expect(breaking(({ race, efforts }) =>
      [race.catch, race.decisive].every((e) => !e || efforts.some((x) => x.startS === e.startS && x.endS === e.endS)),
    )).toEqual([]);
    const now = /^(Full gas now|We see them|This is it|Go now|Close that gap now|This is the moment)/;
    expect(breaking(({ model, efforts }) =>
      model.story.filter((b) => b.kind === "race" && now.test(b.text)).every((b) => efforts.some((e) => b.atS >= e.startS && b.atS <= e.startS + 15)),
    )).toEqual([]);
  });

  it("only gives a gap that is true at that second", () => {
    expect(breaking(({ model, race }) =>
      model.story.filter((b) => b.kind === "race").every((b) => {
        const gap = /(?:The gap is|You have) (?:down to )?(.+?)(?: and growing)?\./.exec(b.text)?.[1];
        const { phase, gapS } = race.stateAt(b.atS);
        if (!gap || gap === "the last one") return true;
        return phase !== "bunch" && phase !== "group" && gap === gapWords(gapS) && /You have/.test(b.text) === (phase === "away");
      }),
    )).toEqual([]);
  });

  it("does not bring back a rider who was dropped or had a flat tyre", () => {
    expect(breaking(({ model }) => {
      const lines = model.story.filter((b) => b.kind === "race").map((b) => b.text);
      return lines.every((text, i) => {
        const gone = /(The [\w ]+?) (?:is dropped|has a flat tyre)\./.exec(text)?.[1];
        return !gone || !lines.slice(i + 1).some((t) => t.includes(gone));
      });
    })).toEqual([]);
  });

  it("ends with a result that fits the race", () => {
    expect(breaking(({ model, race }) => {
      const last = model.story.at(-1)!;
      return last.title === "Result" && last.atS === model.totalSeconds - 1 && /alone/.test(last.text) === (race.ending === "solo");
    })).toEqual([]);
  });
});
