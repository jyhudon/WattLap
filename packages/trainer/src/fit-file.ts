/** Writes the ride as a FIT activity file, the format Xert and Intervals.icu import. */
import type { CourseSample } from "@wattlap/course-model";
import type { RideSecond } from "./ride-log.js";

const FIT_EPOCH_S = 631065600;
const CYCLING = 2;
const VIRTUAL_ACTIVITY = 58;
/** A gap longer than this is a pause */
const PAUSE_S = 2;

type Size = 1 | 2 | 4;
/** Field number, bytes, value */
type Field = [id: number, size: Size, value: number, type?: number];
// FIT base types for unsigned numbers; `enum` is 0x00
const UNSIGNED: Record<Size, number> = { 1: 0x02, 2: 0x84, 4: 0x86 };
const ENUM = 0x00;

const CRC = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01,
  0x8801, 0x4400,
];
export function fitCrc(bytes: ArrayLike<number>): number {
  let crc = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    crc = (crc >> 4) ^ CRC[crc & 15]! ^ CRC[b & 15]!;
    crc = (crc >> 4) ^ CRC[crc & 15]! ^ CRC[b >> 4]!;
  }
  return crc;
}

class Writer {
  readonly bytes: number[] = [];
  private known = new Map<number, string>();

  message(local: number, global: number, fields: Field[]): void {
    const shape = fields.flatMap(([id, size, , type]) => [id, size, type ?? UNSIGNED[size]]);
    if (this.known.get(local) !== `${global}:${shape}`) {
      this.known.set(local, `${global}:${shape}`);
      this.bytes.push(0x40 | local, 0, 0);
      this.number(global, 2);
      this.bytes.push(fields.length, ...shape);
    }
    this.bytes.push(local);
    for (const [, size, value] of fields) this.number(Math.max(0, Math.round(value)), size);
  }

  private number(value: number, size: Size): void {
    for (let i = 0; i < size; i++) this.bytes.push(Math.floor(value / 256 ** i) % 256);
  }
}

export function fitFile(ride: RideSecond[], samples: CourseSample[]): Uint8Array<ArrayBuffer> {
  if (ride.length === 0) throw new Error("Nothing was ridden yet");
  const w = new Writer();
  const at = (s: number) => s - FIT_EPOCH_S;
  const start = ride[0]![0];
  const end = ride.at(-1)![0] + 1;
  const timer = (time: number, running: boolean) =>
    w.message(1, 21, [[253, 4, at(time)], [0, 1, 0, ENUM], [1, 1, running ? 0 : 4, ENUM]]);

  // File: an activity, made by software without a maker's number
  w.message(0, 0, [[0, 1, 4, ENUM], [1, 2, 255], [2, 2, 0], [4, 4, at(start)]]);
  timer(start, true);
  let metres = 0;
  let previous = start - 1;
  for (const [time, watts, rpm, courseS] of ride) {
    if (time - previous > PAUSE_S) {
      timer(previous + 1, false);
      timer(time, true);
    }
    previous = time;
    const i = Math.max(0, Math.min(samples.length - 1, Math.floor(courseS)));
    const here = samples[i]!;
    const speed = (here.km - (samples[i - 1]?.km ?? 0)) * 1000;
    metres += speed;
    w.message(2, 20, [
      [253, 4, at(time)],
      [7, 2, watts],
      [4, 1, rpm],
      [5, 4, metres * 100],
      [6, 2, speed * 1000],
      [2, 2, (here.heightM + 500) * 5],
    ]);
  }
  timer(end, false);

  const work = ride.reduce((sum, s) => sum + s[1], 0);
  const turning = ride.filter((s) => s[2] > 0);
  const totals: Field[] = [
    [253, 4, at(end)],
    [2, 4, at(start)],
    [7, 4, (end - start) * 1000],
    [8, 4, ride.length * 1000],
    [9, 4, metres * 100],
  ];
  const averages = (first: number): Field[] => [
    [first, 1, turning.length ? turning.reduce((sum, s) => sum + s[2], 0) / turning.length : 0],
    [first + 2, 2, work / ride.length],
    [first + 3, 2, Math.max(...ride.map((s) => s[1]))],
  ];
  w.message(3, 19, [[254, 2, 0], ...totals, [0, 1, 9, ENUM], [1, 1, 1, ENUM], ...averages(17), [41, 4, work], [25, 1, CYCLING, ENUM]]);
  w.message(4, 18, [
    [254, 2, 0],
    ...totals,
    [0, 1, 8, ENUM],
    [1, 1, 1, ENUM],
    [5, 1, CYCLING, ENUM],
    [6, 1, VIRTUAL_ACTIVITY, ENUM],
    ...averages(18),
    [48, 4, work],
    [25, 2, 0],
    [26, 2, 1],
  ]);
  w.message(5, 34, [[253, 4, at(end)], [0, 4, ride.length * 1000], [1, 2, 1], [2, 1, 0, ENUM], [3, 1, 26, ENUM], [4, 1, 1, ENUM]]);

  const header = [14, 0x20, 0x54, 0x08, ...[0, 1, 2, 3].map((i) => Math.floor(w.bytes.length / 256 ** i) % 256), 0x2e, 0x46, 0x49, 0x54];
  const head = fitCrc(header);
  const all = [...header, head & 255, head >> 8, ...w.bytes];
  const crc = fitCrc(all);
  return new Uint8Array([...all, crc & 255, crc >> 8]);
}
