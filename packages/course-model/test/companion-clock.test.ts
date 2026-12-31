import { expect, it } from "vitest";
import { CompanionClock } from "../src/index.js";

const setup = () => {
  let t = 1_000_000;
  const now = () => t;
  return { now, wait: (s: number) => void (t += s * 1000), clock: new CompanionClock(5400, undefined, now) };
};

it("runs, pauses, resumes, nudges and syncs", () => {
  const { clock, wait } = setup();
  wait(50);
  expect(clock.current()).toEqual({ state: "ready", second: 0 });
  clock.start();
  wait(100);
  clock.pause();
  wait(500);
  expect(clock.current()).toEqual({ state: "paused", second: 100 });
  clock.nudge(-30);
  expect(clock.current().second).toBe(70);
  clock.resume();
  wait(10);
  clock.nudge(5);
  expect(clock.current()).toEqual({ state: "riding", second: 85 });
  clock.jumpTo(3000);
  wait(1);
  expect(clock.current().second).toBe(3001);
  clock.resume();
  expect(clock.current().second).toBe(3001);
});

it("is exact after a long sleep and stops at the finish", () => {
  const { clock, wait } = setup();
  clock.start();
  wait(5399);
  expect(clock.current()).toEqual({ state: "riding", second: 5399 });
  wait(600);
  expect(clock.current()).toEqual({ state: "finished", second: 5400 });
});

it("survives a reload, riding or paused", () => {
  const { clock, wait, now } = setup();
  clock.start();
  wait(60);
  const riding = new CompanionClock(5400, JSON.parse(JSON.stringify(clock.snapshot())), now);
  wait(40);
  expect(riding.current()).toEqual({ state: "riding", second: 100 });
  riding.pause();
  wait(40);
  expect(new CompanionClock(5400, riding.snapshot(), now).current()).toEqual({ state: "paused", second: 100 });
});
