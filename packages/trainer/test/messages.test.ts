import { describe, expect, it } from "vitest";
import { makeModel } from "../../course-model/test/helpers.js";
import { crankRpm, fitFile, readAnswer, readBikeData, readPowerData, slopeMessage, type RideSecond } from "../src/index.js";
import { fitCrc } from "../src/fit-file.js";

const view = (...b: number[]) => new DataView(new Uint8Array(b).buffer);

describe("Bluetooth messages", () => {
  it("sends a slope in hundredths of a percent", () => {
    expect([...new Uint8Array(slopeMessage(-1.5))]).toEqual([0x11, 0, 0, 0x6a, 0xff, 40, 51]);
  });
  it("reads speed, cadence and power around optional fields", () => {
    const d = readBikeData(view(0b1110100, 0, 0x08, 0x07, 175, 0, 1, 2, 3, 5, 0, 200, 0));
    expect(d).toEqual({ speedMs: 5, rpm: 87.5, watts: 200 });
  });
  it("reads power and crank turns, also over the counter's end", () => {
    expect(readPowerData(view(0x20, 0, 250, 0, 2, 0, 0, 4))).toEqual({ watts: 250, crank: { revs: 2, time: 1024 } });
    expect(crankRpm({ revs: 65535, time: 65024 }, { revs: 0, time: 256 })).toBe(80);
    expect(crankRpm({ revs: 5, time: 9 }, { revs: 5, time: 9 })).toBeUndefined();
  });
  it("reads an answer", () => {
    expect(readAnswer(view(0x80, 0x11, 1))).toEqual({ command: 0x11, code: 1 });
    expect(readAnswer(view(1, 2))).toBeUndefined();
  });
});

describe("FIT file", () => {
  const { model } = makeModel("tour-of-flanders", "L2", 60, 1);
  const ride: RideSecond[] = Array.from({ length: 1200 }, (_, i) => [1_800_000_000 + i + (i >= 600 ? 90 : 0), 200 + (i % 50), 80, i]);
  const file = fitFile(ride, model.samples);
  it("is complete and its checksums are right", () => {
    expect(String.fromCharCode(...file.slice(8, 12))).toBe(".FIT");
    expect(new DataView(file.buffer).getUint32(4, true)).toBe(file.length - 16);
    expect(fitCrc(file)).toBe(0);
  });
  it("refuses an empty ride", () => {
    expect(() => fitFile([], model.samples)).toThrow();
  });
});
