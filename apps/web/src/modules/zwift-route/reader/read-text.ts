/** Reads Zwift's numbers by comparing each character with Zwift's own digit shapes. */
import shapes from "./digit-shapes.json";

/** The part of a canvas ImageData that reading needs */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** White text on a dark or see-through panel, or black text on a white label */
export type Ink = "light" | "dark";

export interface Reading {
  text: string;
  /** Mean difference from the known shapes, 0 is a perfect match */
  error: number;
}

export const SHAPE_W = 10;
export const SHAPE_H = 15;
const MAX_ERROR = 0.24;

interface Part extends Box {
  cells: number[];
}

const known = (shapes as [string, number, string][]).map(([digit, aspect, hex]) => ({
  digit,
  aspect,
  cells: Array.from(hex, (c) => parseInt(c, 16) / 15),
}));

function brightness(img: Pixels, box: Box, ink: Ink): { g: Uint8Array; w: number; h: number } {
  const x0 = Math.max(0, Math.round(box.x0));
  const y0 = Math.max(0, Math.round(box.y0));
  const w = Math.min(img.width, Math.round(box.x1)) - x0;
  const h = Math.min(img.height, Math.round(box.y1)) - y0;
  if (w < 3 || h < 5) return { g: new Uint8Array(0), w: 0, h: 0 };
  const g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const at = ((y + y0) * img.width + x + x0) * 4;
      const [r, gr, b] = [img.data[at]!, img.data[at + 1]!, img.data[at + 2]!];
      g[y * w + x] = ink === "light" ? Math.min(r, gr, b) : 255 - Math.max(r, gr, b);
    }
  }
  return { g, w, h };
}

/** Levels that could separate text from what is behind it */
function cutoffs(g: Uint8Array): number[] {
  const count = new Array<number>(256).fill(0);
  for (const v of g) count[v]!++;
  let max = 255;
  while (max > 0 && count[max]! < 3) max--;
  let seen = 0;
  let median = 0;
  while ((seen += count[median]!) < g.length / 2) median++;
  if (max - median < 28) return [];
  const between = (part: number) => median + (max - median) * part;
  return [between(0.5), between(0.68), between(0.36), between(0.82)];
}

/** Connected groups of text pixels, left to right */
function partsOf(g: Uint8Array, w: number, h: number, cutoff: number): Part[] {
  const seen = new Uint8Array(w * h);
  const parts: Part[] = [];
  for (let start = 0; start < g.length; start++) {
    if (seen[start] || g[start]! < cutoff) continue;
    const part: Part = { x0: w, y0: h, x1: 0, y1: 0, cells: [] };
    const queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const at = queue.pop()!;
      part.cells.push(at);
      const x = at % w;
      const y = (at - x) / w;
      part.x0 = Math.min(part.x0, x);
      part.x1 = Math.max(part.x1, x + 1);
      part.y0 = Math.min(part.y0, y);
      part.y1 = Math.max(part.y1, y + 1);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx++) {
          const next = ny * w + nx;
          if (!seen[next] && g[next]! >= cutoff) {
            seen[next] = 1;
            queue.push(next);
          }
        }
      }
    }
    parts.push(part);
  }
  return parts.sort((a, b) => a.x0 - b.x0);
}

/** A character drawn on a small fixed grid, with soft edges */
function shapeOf(part: Part, g: Uint8Array, w: number, cutoff: number): number[] {
  const pw = part.x1 - part.x0;
  const ph = part.y1 - part.y0;
  const own = new Set(part.cells);
  const out: number[] = [];
  const at = (x: number, y: number) => {
    const i = (part.y0 + y) * w + part.x0 + x;
    if (!own.has(i)) return 0;
    return Math.min(1, 0.5 + (g[i]! - cutoff) / 80);
  };
  const STEPS = 3;
  for (let cy = 0; cy < SHAPE_H; cy++) {
    for (let cx = 0; cx < SHAPE_W; cx++) {
      let sum = 0;
      for (let sy = 0; sy < STEPS; sy++) {
        for (let sx = 0; sx < STEPS; sx++) {
          sum += at(
            Math.min(pw - 1, Math.floor(((cx + (sx + 0.5) / STEPS) / SHAPE_W) * pw)),
            Math.min(ph - 1, Math.floor(((cy + (sy + 0.5) / STEPS) / SHAPE_H) * ph)),
          );
        }
      }
      out.push(sum / (STEPS * STEPS));
    }
  }
  return out;
}

export interface Glyph {
  aspect: number;
  cells: number[];
}

function closest(glyph: Glyph): { digit: string; error: number } {
  let best = { digit: "", error: 1 };
  for (const k of known) {
    let sum = 0;
    for (let i = 0; i < k.cells.length; i++) sum += Math.abs(k.cells[i]! - glyph.cells[i]!);
    const error = sum / k.cells.length + Math.abs(k.aspect - glyph.aspect) * 0.6;
    if (error < best.error) best = { digit: k.digit, error };
  }
  return best;
}

interface Line {
  /** Digits as shapes, punctuation as text */
  items: (Glyph | string)[];
}

/** The parts after the last wide gap */
function lastWord(parts: Part[]): Part[] {
  const tall = Math.max(0, ...parts.slice(-2).map((p) => p.y1 - p.y0));
  let from = parts.length - 1;
  while (from > 0 && parts[from]!.x0 - Math.max(...parts.slice(0, from).map((p) => p.x1)) < tall * 0.38) from--;
  return parts.slice(Math.max(0, from));
}

/** Splits one line of text into digits and signs, or gives null when it isn't a number */
function splitLine(g: Uint8Array, w: number, h: number, cutoff: number, afterIcon: boolean): Line | null {
  let parts = partsOf(g, w, h, cutoff).filter((p) => p.cells.length > 2);
  if (afterIcon) {
    // The unit starts right after the number, so a sliver of it can be in the box
    const high = Math.max(0, ...parts.map((p) => p.y1 - p.y0));
    parts = lastWord(parts.filter((p) => p.x1 < w || p.x1 - p.x0 > high * 0.35));
  }
  if (!parts.length || parts.length > 24) return null;
  const tall = Math.max(...parts.map((p) => p.y1 - p.y0));
  if (tall < 7) return null;
  const digits = parts.filter((p) => p.y1 - p.y0 > tall * 0.82);
  const top = Math.min(...digits.map((p) => p.y0));
  const bottom = Math.max(...digits.map((p) => p.y1));
  if (bottom - top > tall * 1.25) return null;
  const items: Line["items"] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!;
    const [pw, ph] = [p.x1 - p.x0, p.y1 - p.y0];
    const middle = ((p.y0 + p.y1) / 2 - top) / tall;
    if (ph > tall * 0.82) {
      if (pw > tall * 1.15) return null;
      items.push({ aspect: pw / ph, cells: shapeOf(p, g, w, cutoff) });
      continue;
    }
    const next = parts[i + 1];
    const dot = ph < tall * 0.42 && pw < tall * 0.42;
    if (dot && next && next.y1 - next.y0 < tall * 0.42 && Math.abs(next.x0 - p.x0) < tall * 0.18) {
      items.push(":");
      i++;
    } else if (dot && middle > 0.72 && middle < 1.05) items.push(".");
    else if (pw > ph * 1.25 && ph < tall * 0.42 && middle > 0.25 && middle < 0.8) items.push("-");
    else if (ph > tall * 0.4 && Math.abs(pw / ph - 1) < 0.4 && middle > 0.3 && middle < 0.8) items.push("+");
    else if (p.cells.length > tall * tall * 0.05) return null;
  }
  // Digits that run over the left edge: one may be missing. A sign in front rules that out.
  if (typeof items[0] !== "string" && digits[0]!.x0 === 0) return null;
  return { items };
}

/** Best reading of the box that has the expected form */
export function readText(img: Pixels, box: Box, ink: Ink, form: RegExp, afterIcon = false): Reading | null {
  const { g, w, h } = brightness(img, box, ink);
  let best: Reading | null = null;
  for (const cutoff of cutoffs(g)) {
    const line = splitLine(g, w, h, cutoff, afterIcon);
    if (!line) continue;
    let text = "";
    let error = 0;
    let digits = 0;
    for (const item of line.items) {
      if (typeof item === "string") {
        text += item;
        continue;
      }
      const match = closest(item);
      text += match.digit;
      error += match.error;
      digits++;
      if (match.error > MAX_ERROR) error = 99;
    }
    if (!digits || !form.test(text)) continue;
    error /= digits;
    if (error <= MAX_ERROR && (!best || error < best.error)) best = { text, error };
  }
  return best;
}

/** Used once, to collect the known shapes */
export function glyphsIn(img: Pixels, box: Box, ink: Ink): Glyph[] {
  const { g, w, h } = brightness(img, box, ink);
  const cutoff = cutoffs(g)[0];
  const line = cutoff === undefined ? null : splitLine(g, w, h, cutoff, false);
  return (line?.items ?? []).filter((i): i is Glyph => typeof i !== "string");
}
