import { existsSync, readFileSync } from "node:fs";
import { getRawBlueprint, type RawRaceBlueprint } from "@wattlap/core";
import { describe, expect, it } from "vitest";
import { allRadioLines, radioLines } from "../src/index.js";
import { otherWaysOf, wordNote } from "../src/build-story.js";
import { spokenName } from "../src/radio-lines.js";
import { LEVELS, makeModel, RACES } from "./helpers.js";

const web = new URL("../../../apps/web/", import.meta.url);
const clips = JSON.parse(readFileSync(new URL("src/modules/course-view/radio-clips.json", web), "utf8"));

describe("team radio", () => {
  it("says passage names in full", () => {
    expect(spokenName("Paterberg (2nd/final passage)")).toBe("Paterberg, final passage.");
    expect(spokenName("Cauberg — 1st Passage")).toBe("Cauberg, first Passage.");
    expect(spokenName("Nieuwe Kruisberg/Hotond")).toBe("Nieuwe Kruisberg, Hotond.");
    expect(spokenName("Koppenberg")).toBe("Koppenberg.");
    expect(spokenName("Mount Royal — Lap 12")).toBe("Mount Royal.");
  });

  it("uses a course file's own other ways, and lists them for recording", () => {
    const note = "Here it comes.";
    const race = structuredClone(getRawBlueprint("amstel-gold-race")!) as RawRaceBlueprint & { radio?: unknown };
    for (const f of race.sectors.flatMap((s) => s.features ?? [])) f.tactical_note = note;
    race.radio = { other_ways: { [note]: ["Get ready for this one, please."] } };
    expect(allRadioLines(race).map((l) => l.text)).toContain("Get ready for this one, please.");
    const said = Array.from({ length: 12 }, (_, seed) => wordNote("A new hill", note, seed, otherWaysOf(race)));
    expect(new Set(said).size).toBe(2);
  });

  it.each(RACES)("%s: every possible line has a recording", (race) => {
    for (const { voice, text } of allRadioLines(getRawBlueprint(race)!)) {
      const file = clips[voice][text];
      expect(file, text).toBeDefined();
      expect(existsSync(new URL(`public/radio/${file}.mp3`, web)), text).toBe(true);
    }
  });

  it.each(RACES)("%s: rides only say recorded lines", (race) => {
    for (const level of LEVELS)
      for (const minutes of [60, 120])
        for (const seed of [1, 2]) {
          const { model } = makeModel(race, level, minutes, seed);
          for (const { voice, text } of model.story.flatMap(radioLines)) expect(clips[voice][text], text).toBeDefined();
        }
  });
});
