import { existsSync, readFileSync } from "node:fs";
import { getRawBlueprint } from "@wattlap/core";
import { describe, expect, it } from "vitest";
import { allRadioLines, radioLines } from "../src/index.js";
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
