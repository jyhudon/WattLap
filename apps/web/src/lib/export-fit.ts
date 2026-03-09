/**
 * FIT Export — Garmin Flexible and Interoperable Data Transfer
 *
 * Generates binary .fit workout files compatible with Garmin Connect,
 * Garmin devices, TrainingPeaks, and Wahoo. Implements FIT Protocol 1.0
 * with FIT Profile 21.xx workout message schema.
 *
 * Binary layout:
 *   File Header (14 bytes) → data records → File CRC (2 bytes)
 *
 * Data records written:
 *   1. Definition + Data: file_id  (msg 0)
 *   2. Definition + Data: workout  (msg 26)
 *   3. Definition:        workout_step (msg 27)
 *   4. Data × N:          workout_step (one per power segment)
 */
import type { PowerTimeline } from "@wattlap/core";

// ─── CRC ──────────────────────────────────────────────────────────────────────

const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401,
  0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
] as const;

function computeCRC(bytes: number[]): number {
  let crc = 0;
  for (const b of bytes) {
    let tmp = CRC_TABLE[crc & 0xf]!;
    crc = (crc >> 4) & 0x0fff;
    crc ^= tmp ^ CRC_TABLE[b & 0xf]!;
    tmp = CRC_TABLE[crc & 0xf]!;
    crc = (crc >> 4) & 0x0fff;
    crc ^= tmp ^ CRC_TABLE[(b >> 4) & 0xf]!;
  }
  return crc;
}

// ─── Byte Buffer ──────────────────────────────────────────────────────────────

class Buf {
  private readonly _b: number[] = [];

  u8(v: number): this {
    this._b.push(v & 0xff);
    return this;
  }

  u16(v: number): this {
    this._b.push(v & 0xff, (v >> 8) & 0xff);
    return this;
  }

  u32(v: number): this {
    this._b.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff);
    return this;
  }

  /** Write a null-padded UTF-8 string into exactly `len` bytes. */
  str(s: string, len: number): this {
    const enc = new TextEncoder().encode(s.slice(0, len - 1));
    for (let i = 0; i < len; i++) this._b.push(i < enc.length ? enc[i]! : 0);
    return this;
  }

  get bytes(): number[] {
    return this._b;
  }
}

// ─── FIT Constants ────────────────────────────────────────────────────────────

/** Seconds between Unix epoch (1970-01-01) and Garmin epoch (1989-12-31). */
const GARMIN_EPOCH = 631065600;

// FIT global message numbers (FIT Profile 21.xx)
const MSG_FILE_ID = 0;
const MSG_WORKOUT = 26;
const MSG_STEP = 27;

// Local message type indices (0–15, arbitrary assignment)
const LOC_FID = 0;
const LOC_WKT = 1;
const LOC_STEP = 2;

// FIT base type identifiers
const T_ENUM = 0x00; // 1 byte  — invalid = 0xFF
const T_U16 = 0x84;  // 2 bytes — invalid = 0xFFFF
const T_U32 = 0x86;  // 4 bytes — invalid = 0xFFFFFFFF
const T_U32Z = 0x8c; // 4 bytes — invalid = 0x00000000 (zero-invalid variant)
const T_STR = 0x07;  // N bytes, null-padded

// Fixed byte length for the workout name field (23 usable chars + null)
const NAME_LEN = 24;

// FIT field def numbers for message_index (reserved across all messages)
const FIELD_MESSAGE_INDEX = 254;

// ─── Definition Messages ──────────────────────────────────────────────────────

type FieldDef = [fieldNum: number, size: number, baseType: number];

function writeDefMsg(
  buf: Buf,
  localType: number,
  globalMsgNum: number,
  fields: FieldDef[],
): void {
  buf.u8(0x40 | (localType & 0x0f)); // definition record header
  buf.u8(0x00);                        // reserved
  buf.u8(0x00);                        // architecture: little-endian
  buf.u16(globalMsgNum);
  buf.u8(fields.length);
  for (const [n, s, t] of fields) buf.u8(n).u8(s).u8(t);
}

// ─── Power Segmentation ───────────────────────────────────────────────────────

interface WorkoutStep {
  durationMs: number;
  powerW: number;
  /** FIT intensity enum: 0 = active, 1 = rest */
  intensity: 0 | 1;
}

/**
 * Flatten and segment the PowerTimeline into constant-power steps.
 *
 * Uses the same ±5W tolerance approach as the ZWO and MRC exporters,
 * then merges micro-segments (<3 s) into their predecessor.
 */
function segmentToSteps(timeline: PowerTimeline, cp: number): WorkoutStep[] {
  const pw: number[] = [];
  for (const ev of timeline.events) pw.push(...ev.power_profile);
  if (pw.length === 0) return [];

  // Segment into ±5W blocks
  const segs: Array<{ n: number; sum: number }> = [];
  let cur = { n: 1, sum: pw[0]! };
  for (let i = 1; i < pw.length; i++) {
    if (Math.abs(pw[i]! - cur.sum / cur.n) <= 5) {
      cur.sum += pw[i]!;
      cur.n++;
    } else {
      segs.push(cur);
      cur = { n: 1, sum: pw[i]! };
    }
  }
  segs.push(cur);

  // Merge micro-segments (<3 s) into predecessor
  const merged: typeof segs = [];
  for (const seg of segs) {
    if (merged.length > 0 && seg.n < 3) {
      merged[merged.length - 1]!.n += seg.n;
      merged[merged.length - 1]!.sum += seg.sum;
    } else {
      merged.push({ ...seg });
    }
  }

  return merged.map((seg) => {
    const powerW = Math.round(seg.sum / seg.n);
    return {
      durationMs: seg.n * 1000,
      powerW,
      intensity: powerW < cp * 0.5 ? 1 : 0,
    };
  });
}

// ─── FIT Generator ────────────────────────────────────────────────────────────

/**
 * Generate a binary Garmin FIT workout file from a PowerTimeline.
 *
 * @param timeline - Optimizer PowerTimeline output
 * @param cp       - Critical Power / FTP in watts
 * @param name     - Workout name (max 23 characters, truncated if longer)
 * @returns        - Raw FIT file bytes as Uint8Array
 */
export function generateFIT(
  timeline: PowerTimeline,
  cp: number,
  name = "WattLap Workout",
): Uint8Array {
  const steps = segmentToSteps(timeline, cp);
  const garminNow = Math.max(0, Math.floor(Date.now() / 1000) - GARMIN_EPOCH);

  // ── Data records ────────────────────────────────────────────────────────────
  const d = new Buf();

  // file_id definition ─────────────────────────────────────────────────────
  writeDefMsg(d, LOC_FID, MSG_FILE_ID, [
    [0, 1, T_ENUM],  // type
    [1, 2, T_U16],   // manufacturer
    [2, 2, T_U16],   // product
    [3, 4, T_U32Z],  // serial_number (zero = invalid/unset)
    [4, 4, T_U32],   // time_created
  ]);

  // file_id data
  d.u8(LOC_FID)
    .u8(5)           // type = workout
    .u16(255)        // manufacturer = development (255)
    .u16(0)          // product = 0
    .u32(0)          // serial_number = unset
    .u32(garminNow); // time_created

  // workout definition ─────────────────────────────────────────────────────
  writeDefMsg(d, LOC_WKT, MSG_WORKOUT, [
    [4, 1, T_ENUM],       // sport
    [6, 2, T_U16],        // num_valid_steps
    [8, NAME_LEN, T_STR], // wkt_name
  ]);

  // workout data
  d.u8(LOC_WKT)
    .u8(2)                    // sport = cycling
    .u16(steps.length)        // num_valid_steps
    .str(name, NAME_LEN);     // wkt_name

  // workout_step definition ────────────────────────────────────────────────
  writeDefMsg(d, LOC_STEP, MSG_STEP, [
    [FIELD_MESSAGE_INDEX, 2, T_U16], // message_index (reserved field 254)
    [1, 1, T_ENUM],                  // duration_type
    [2, 4, T_U32],                   // duration_value (ms for time type)
    [3, 1, T_ENUM],                  // target_type
    [4, 4, T_U32],                   // target_value
    [5, 4, T_U32],                   // custom_target_value_low (watts)
    [6, 4, T_U32],                   // custom_target_value_high (watts)
    [7, 1, T_ENUM],                  // intensity
  ]);

  // workout_step data messages (one per segment) ───────────────────────────
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i]!;
    d.u8(LOC_STEP)
      .u16(i)          // message_index
      .u8(0)           // duration_type = 0 (time, duration_value in ms)
      .u32(s.durationMs)
      .u8(4)           // target_type = 4 (power, use custom range)
      .u32(0)          // target_value = 0 (defers to custom_target_value_*)
      .u32(s.powerW)   // custom_target_value_low  (exact watt target)
      .u32(s.powerW)   // custom_target_value_high (exact watt target)
      .u8(s.intensity);
  }

  const dataBytes = d.bytes;

  // ── File header (14 bytes) ──────────────────────────────────────────────
  const h = new Buf();
  h.u8(14)                   // header_size
   .u8(0x10)                 // protocol_version = 1.0
   .u16(2132)                // profile_version = 21.32
   .u32(dataBytes.length)    // data_size (bytes of records, excluding header + file CRC)
   .u8(0x2e).u8(0x46).u8(0x49).u8(0x54); // ".FIT" ASCII magic
  h.u16(computeCRC(h.bytes)); // header CRC (covers bytes 0–11)

  // ── File CRC (covers header + all data records) ─────────────────────────
  const all = [...h.bytes, ...dataBytes];
  const fileCrc = computeCRC(all);

  const out = new Uint8Array(all.length + 2);
  out.set(all);
  out[all.length] = fileCrc & 0xff;
  out[all.length + 1] = (fileCrc >> 8) & 0xff;

  return out;
}

/**
 * Trigger a browser download of a binary .fit workout file.
 */
export function downloadFIT(
  timeline: PowerTimeline,
  cp: number,
  filename = "wattlap-workout.fit",
): void {
  const data = generateFIT(timeline, cp);
  const blob = new Blob([data.buffer as ArrayBuffer], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
