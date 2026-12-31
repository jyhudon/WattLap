import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import reference from "./reference-power.json" with { type: "json" };
import { ATHLETES, makeWorkout } from "./helpers.js";

/** Recorded from the engine before the course view existed (commit 4a8c246). */
it("the engine still gives the reference power, second by second", () => {
  const changed: string[] = [];
  for (const [key, hash] of Object.entries(reference)) {
    const [race, level, minutes, seed, athlete] = key.split("|");
    const { timeline } = makeWorkout(race!, level as "L1", Number(minutes), Number(seed), ATHLETES[Number(athlete)]);
    const power = JSON.stringify(timeline.events.map((e) => e.power_profile));
    if (createHash("sha256").update(power).digest("hex").slice(0, 16) !== hash) changed.push(key);
  }
  expect(changed).toEqual([]);
  expect(Object.keys(reference)).toHaveLength(432);
}, 60_000);
