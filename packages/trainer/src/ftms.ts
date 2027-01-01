/** Bluetooth Fitness Machine and Cycling Power messages, as bytes. */
export const UUID = {
  fitnessMachine: 0x1826,
  bikeData: 0x2ad2,
  control: 0x2ad9,
  status: 0x2ada,
  cyclingPower: 0x1818,
  powerData: 0x2a63,
} as const;

export const ACCEPTED = 1;
export const NOT_PERMITTED = 5;

export const askForControl = (): ArrayBuffer => new Uint8Array([0x00]).buffer;

/** Simulated road: no wind, rolling 0.0040, air 0.51 kg/m. Only the slope changes. */
export function slopeMessage(pct: number): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(7));
  v.setUint8(0, 0x11);
  v.setInt16(1, 0, true);
  v.setInt16(3, Math.round(pct * 100), true);
  v.setUint8(5, 40);
  v.setUint8(6, 51);
  return v.buffer;
}

/** The trainer's answer to a command, or undefined when it is something else */
export function readAnswer(v: DataView): { command: number; code: number } | undefined {
  return v.byteLength >= 3 && v.getUint8(0) === 0x80 ? { command: v.getUint8(1), code: v.getUint8(2) } : undefined;
}

export interface BikeData {
  speedMs?: number;
  rpm?: number;
  watts?: number;
}

export function readBikeData(v: DataView): BikeData {
  const flags = v.getUint16(0, true);
  const has = (bit: number) => ((flags >> bit) & 1) === 1;
  const out: BikeData = {};
  let i = 2;
  if (!has(0)) {
    out.speedMs = v.getUint16(i, true) / 360;
    i += 2;
  }
  if (has(1)) i += 2;
  if (has(2)) {
    out.rpm = v.getUint16(i, true) / 2;
    i += 2;
  }
  if (has(3)) i += 2;
  if (has(4)) i += 3;
  if (has(5)) i += 2;
  if (has(6)) out.watts = v.getInt16(i, true);
  return out;
}

export interface PowerData {
  watts: number;
  crank?: { revs: number; time: number };
}

export function readPowerData(v: DataView): PowerData {
  const flags = v.getUint16(0, true);
  const out: PowerData = { watts: v.getInt16(2, true) };
  let i = 4;
  if (flags & 1) i += 1;
  if (flags & 4) i += 2;
  if (flags & 16) i += 6;
  if (flags & 32) out.crank = { revs: v.getUint16(i, true), time: v.getUint16(i + 2, true) };
  return out;
}

/** Cadence between two crank readings, or undefined when the crank did not turn */
export function crankRpm(a: { revs: number; time: number }, b: { revs: number; time: number }): number | undefined {
  const revs = (b.revs - a.revs) & 0xffff;
  const time = (b.time - a.time) & 0xffff;
  return revs && time ? (revs * 1024 * 60) / time : undefined;
}
