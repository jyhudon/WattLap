import { expect, it } from "vitest";
import { generateZWO } from "../../../apps/web/src/lib/export-zwo.js";
import { generateMRC } from "../../../apps/web/src/lib/export-mrc.js";
import { addMessagesToZwo } from "../src/index.js";
import { RACES, makeModel } from "./helpers.js";

const steps = (zwo: string) => [...zwo.matchAll(/<SteadyState Duration="(\d+)" Power="([\d.]+)"/g)].map((m) => [Number(m[1]), m[2]]);

for (const race of RACES) {
  it(`${race}: files last as long as the course; messages sit at their time and change no step`, () => {
    const { workout, model } = makeModel(race, "L2", 90, 3);
    const plain = generateZWO(workout.timeline, workout.athlete.CP);
    const withNotes = addMessagesToZwo(plain, model.story);

    expect(steps(plain).reduce((s, [d]) => s + (d as number), 0)).toBe(model.totalSeconds);
    const lastMrc = generateMRC(workout.timeline, workout.athlete.CP).split("\n").at(-2)!;
    expect(Math.abs(Number(lastMrc.split("\t")[0]) * 60 - model.totalSeconds)).toBeLessThanOrEqual(1);
    expect(steps(withNotes)).toEqual(steps(plain));

    // Read the messages back at their absolute time
    const read: Array<{ atS: number; text: string }> = [];
    let start = 0;
    for (const m of withNotes.matchAll(/<SteadyState Duration="(\d+)"[^>]*?(\/>|>([\s\S]*?)<\/SteadyState>)/g)) {
      for (const e of (m[3] ?? "").matchAll(/timeoffset="(\d+)" message="([^"]*)"/g)) {
        expect(Number(e[1])).toBeLessThan(Number(m[1]));
        read.push({ atS: start + Number(e[1]), text: e[2]! });
      }
      start += Number(m[1]);
    }
    expect(read.every((r) => r.text.length <= 100)).toBe(true);
    // The result comes on the line, too late for a message
    for (const beat of model.story.filter((b) => b.title !== "Result")) expect(read.some((r) => r.atS === beat.atS)).toBe(true);
  });
}

it("returns the file unchanged when there is no story", () => {
  const { workout } = makeModel("strade-bianche", "L1", 60, 1);
  const plain = generateZWO(workout.timeline, 260);
  expect(addMessagesToZwo(plain, [])).toBe(plain);
});
