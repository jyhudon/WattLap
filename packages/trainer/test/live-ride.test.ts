import { describe, expect, it } from "vitest";
import { makeModel } from "../../course-model/test/helpers.js";
import { plannedStrain } from "../src/index.js";
import { Session, type Legs } from "./rider.js";

const ATHLETE = { PP: 1100, HIE: 22000, CP: 300 };
const flanders = makeModel("tour-of-flanders", "L2", 60, 1, ATHLETE);
const steady: Legs = (w) => w;
const pct = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.floor((v.length - 1) * p)]!;

function ridden(s: Session) {
  const rpm = s.seconds.slice(30).map((x) => x.rpm);
  const jolt = s.seconds.slice(30).map((x) => x.jolt);
  const off = s.seconds.slice(30).map((x) => Math.abs(x.watts / x.targetW - 1));
  return { low: Math.min(...rpm), p5: pct(rpm, 0.05), mid: pct(rpm, 0.5), p95: pct(rpm, 0.95), high: Math.max(...rpm), jolt: Math.max(...jolt), p99: pct(jolt, 0.99), off: pct(off, 0.5), moves: s.ride.shifter.moves };
}

describe("riding a whole race", () => {
  for (const race of ["tour-of-flanders", "amstel-gold-race", "strade-bianche", "paris-roubaix"]) {
    it(`${race}: a rider on target stays in the range and hears every message on time`, () => {
      const { model } = makeModel(race, "L3", 90, 3, ATHLETE);
      const s = new Session(model, ATHLETE);
      s.ride.start();
      s.go(steady);
      const r = ridden(s);
      if (process.env.SHOW) console.log(race, JSON.stringify(r), s.slopes.length, s.shouts.length);
      expect(s.ride.current().state).toBe("finished");
      expect(r.p5).toBeGreaterThan(70);
      expect(r.p95).toBeLessThan(91);
      expect(r.low).toBeGreaterThan(58);
      expect(r.high).toBeLessThan(97);
      expect(r.jolt).toBeLessThan(35);
      expect(s.said.map((x) => x.beat)).toEqual(model.story);
      for (const { beat, atS } of s.said) expect(atS - beat.atS).toBeLessThan(0.5);
      // The ridden strain is the planned one
      const plan = plannedStrain(model.samples.map((x) => x.targetW), ATHLETE).at(-1)!;
      expect(Math.abs(s.ride.log.strain.xss.total / plan - 1)).toBeLessThan(0.04);
    });
  }

  // The engine's total also counts work that never reaches the timeline, so it is a little higher
  it("the planned strain is close to WattLap's total", () => {
    const { model, workout } = flanders;
    const plan = plannedStrain(model.samples.map((x) => x.targetW), ATHLETE).at(-1)!;
    expect(plan / workout.timeline.actual_xss.total).toBeGreaterThan(0.85);
    expect(plan / workout.timeline.actual_xss.total).toBeLessThan(1.01);
  });

  it("a low cadence range is followed", () => {
    const s = new Session(flanders.model, ATHLETE, { cadence: { low: 72, high: 82 } });
    s.ride.start();
    s.go(steady);
    const r = ridden(s);
    if (process.env.SHOW) console.log("72-82", JSON.stringify(r));
    expect(r.mid).toBeGreaterThan(74);
    expect(r.mid).toBeLessThan(80);
  });

  it("tired and strong riders keep a cadence they can hold", () => {
    for (const share of [0.7, 1.25]) {
      const s = new Session(flanders.model, ATHLETE);
      s.ride.start();
      s.go((w) => w * share);
      const r = ridden(s);
      if (process.env.SHOW) console.log(share, JSON.stringify(r));
      expect(r.p5).toBeGreaterThan(62);
      expect(r.p95).toBeLessThan(96);
    }
  });
});

describe("shouts", () => {
  it("come once, 10 seconds before the end of each hard effort", () => {
    const s = new Session(flanders.model, ATHLETE);
    s.ride.start();
    s.go(steady);
    expect(s.shouts.length).toBeGreaterThan(3);
    for (const e of s.shouts) expect(e.secondsLeft).toBe(10);
    expect(new Set(s.shouts.map((e) => e.effortNumber)).size).toBe(s.shouts.length);
    for (const e of s.shouts) expect(e.intensity).toBeGreaterThan(1.1);
  });
  it("stay away when the rider is not doing the effort", () => {
    const s = new Session(flanders.model, ATHLETE);
    s.ride.start();
    s.go((w) => Math.min(w, 200));
    expect(s.shouts).toHaveLength(0);
  });
});

describe("stopping and coming back", () => {
  const begin = () => {
    const s = new Session(flanders.model, ATHLETE);
    s.ride.start();
    return s;
  };
  it("starts with the first pedal turns", () => {
    const s = begin();
    s.go(() => 0, 20);
    expect(s.ride.current()).toMatchObject({ state: "ready", second: 0 });
    expect(s.ride.waiting).toBe("pedals");
    s.go(steady, 10);
    expect(s.ride.current().state).toBe("riding");
  });
  it("waits when the rider stops, and goes on with the pedals", () => {
    const s = begin();
    s.go(steady, 100);
    s.go(() => 0, 60);
    expect(s.ride.waiting).toBe("pedals");
    const { second } = s.ride.current();
    expect(second).toBeLessThan(112);
    s.go(steady, 30);
    expect(s.ride.current().second).toBeGreaterThan(second + 20);
  });
  it("a short rest does not stop the race", () => {
    const s = begin();
    s.go(steady, 100);
    s.go(() => 0, 5);
    expect(s.ride.current().state).toBe("riding");
  });
  it("a pause by the rider lasts until resume, and flattens the road", () => {
    const s = begin();
    const climb = flanders.model.features.find((f) => f.avgGradientPct > 5)!;
    s.go(steady, 30);
    s.ride.jumpTo(climb.startS + 15);
    s.go(steady, 15);
    const climbing = s.slopes.at(-1)!;
    s.ride.pause();
    s.go(() => 120, 30);
    expect(s.ride.current().state).toBe("paused");
    expect(s.slopes.at(-1)).toBeLessThan(climbing / 2);
    expect(s.stops).toBeGreaterThan(0);
    s.ride.resume();
    s.go(steady, 5);
    expect(s.ride.current().state).toBe("riding");
  });
  it("waits while the connection is lost and sends the road again", () => {
    const s = begin();
    s.go(steady, 60);
    s.trainer.connected = false;
    s.go(steady, 20);
    expect(s.ride.waiting).toBe("connection");
    const sent = s.slopes.length;
    s.trainer.connected = true;
    s.ride.reconnected();
    s.go(steady, 10);
    expect(s.ride.current().state).toBe("riding");
    expect(s.slopes.length).toBeGreaterThan(sent);
  });
  it("a saved ride goes on where it was, without repeating the radio", () => {
    const a = begin();
    a.go(steady, 700);
    const saved = JSON.parse(JSON.stringify(a.ride.snapshot()));
    const b = new Session(flanders.model, ATHLETE, {}, saved);
    b.ms = a.ms + 60_000;
    expect(b.ride.current().state).toBe("paused");
    b.ride.resume();
    b.go(steady, 5);
    expect(b.ride.current().second).toBeGreaterThan(saved.second);
    expect(b.said.filter((x) => x.beat.atS < saved.second)).toHaveLength(0);
    expect(b.ride.log.strain.xss.total).toBeGreaterThanOrEqual(a.ride.log.strain.xss.total);
    expect(b.ride.log.seconds.length).toBeGreaterThan(a.ride.log.seconds.length);
  });
  it("a jump along the course never jerks the trainer", () => {
    const s = begin();
    s.go(steady, 60);
    const climb = flanders.model.features.find((f) => f.avgGradientPct > 5)!;
    const from = s.seconds.length;
    s.ride.jumpTo(climb.startS + 10);
    s.go(steady, 20);
    expect(Math.max(...s.seconds.slice(from).map((x) => x.jolt))).toBeLessThan(60);
  });
  it("intensity scales the target", () => {
    const s = begin();
    s.ride.settings = { ...s.ride.settings, intensityPct: 90 };
    expect(s.ride.targetAt(0)).toBeCloseTo(flanders.model.samples[0]!.targetW * 0.9);
  });
});
