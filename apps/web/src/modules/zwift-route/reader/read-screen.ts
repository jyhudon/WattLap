/** Finds the numbers on a picture of the Zwift window. */
import { readText, type Box, type Ink, type Pixels } from "./read-text";

export interface ScreenNumbers {
  power?: number;
  cadence?: number;
  heartRate?: number;
  speedKmh?: number;
  distanceKm?: number;
  climbedM?: number;
  elapsedS?: number;
  /** The distance beside the route name on the map panel */
  toGoKm?: number;
  /** Percent, from the white label over the course profile */
  gradient?: number;
  /** Seconds to each rider in the nearby list. Negative is ahead. */
  gaps: number[];
}

type Side = "left" | "centre" | "right";

interface Field {
  side: Side;
  /** x from the side it hangs on, y from the top, in units of a 1049 high window */
  box: Box;
  ink: Ink;
  form: RegExp;
  /** An icon stands left of the number and moves with it */
  afterIcon?: boolean;
}

const box = (x0: number, y0: number, x1: number, y1: number): Box => ({ x0, y0, x1, y1 });
const WHOLE = /^\d{1,4}$/;

/** Measured on a 1913 x 1049 window. Left of each number there is room for more digits. */
const FIELDS = {
  power: { side: "left", box: box(100, 30, 266, 87), ink: "light", form: WHOLE },
  cadence: { side: "left", box: box(82, 114, 151, 145), ink: "light", form: /^\d{1,3}$/ },
  heartRate: { side: "left", box: box(219, 114, 298, 145), ink: "light", form: /^\d{2,3}$/ },
  speed: { side: "centre", box: box(-310, 28, -232, 72), ink: "light", form: /^\d{1,3}$/ },
  distance: { side: "centre", box: box(-172, 28, -57, 72), ink: "light", form: /^\d{1,3}\.\d$/ },
  climbed: { side: "centre", box: box(-22, 28, 92, 72), ink: "light", form: WHOLE },
  elapsed: { side: "centre", box: box(112, 28, 284, 72), ink: "light", form: /^(\d{1,2}:)?\d{1,2}:\d{2}$/ },
  toGo: { side: "right", box: box(-165, 264, -52, 292), ink: "light", form: /^(\d{1,3}\.\d|\d{1,3})$/, afterIcon: true },
} satisfies Record<string, Field>;

const GAP = { x0: -302, x1: -236, first: 340, step: 49.55, rows: 14, own: 7, half: 12.5 };
const GAP_FORM = /^[+-]\d{1,2}:\d{2}$/;

/** Where Zwift's picture sits in the window, and how large its panels are */
export interface Layout {
  left: number;
  right: number;
  top: number;
  scale: number;
}

function place(layout: Layout, side: Side, b: Box): Box {
  const from = side === "left" ? layout.left : side === "right" ? layout.right : (layout.left + layout.right) / 2;
  const s = layout.scale;
  return { x0: from + b.x0 * s, x1: from + b.x1 * s, y0: layout.top + b.y0 * s, y1: layout.top + b.y1 * s };
}

const seconds = (clock: string) => clock.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);

function readFields(img: Pixels, layout: Layout) {
  const texts: Partial<Record<keyof typeof FIELDS, string>> = {};
  let error = 0;
  let found = 0;
  for (const [name, field] of Object.entries(FIELDS) as [keyof typeof FIELDS, Field][]) {
    const reading = readText(img, place(layout, field.side, field.box), field.ink, field.form, field.afterIcon);
    if (!reading) continue;
    texts[name] = reading.text;
    error += reading.error;
    found++;
  }
  return { texts, found, error: found ? error / found : 1 };
}

/** The label moves along the profile, so find its white edge first */
function readGradient(img: Pixels, layout: Layout): number | undefined {
  const strip = place(layout, "centre", box(-311, 140, 311, 171));
  for (const down of [3, 6]) {
    const found = labelAt(img, layout, strip, Math.round(strip.y0 + down * layout.scale));
    if (found !== undefined) return found;
  }
  return undefined;
}

function labelAt(img: Pixels, layout: Layout, strip: Box, y: number): number | undefined {
  let run = 0;
  for (let x = Math.round(strip.x0); x <= strip.x1; x++) {
    const at = (y * img.width + x) * 4;
    if (Math.min(img.data[at]!, img.data[at + 1]!, img.data[at + 2]!) > 225) {
      run++;
      continue;
    }
    if (run > 40 * layout.scale && run < 130 * layout.scale) {
      // The percent sign is at the right end
      const label = { x0: x - run + 2, x1: x - 20 * layout.scale, y0: strip.y0 + 2 * layout.scale, y1: strip.y1 };
      const text = readText(img, label, "dark", /^-?\d{1,2}\.\d$/)?.text;
      if (text) return Number(text);
    }
    run = 0;
  }
  return undefined;
}

export function readScreen(img: Pixels, layout: Layout): ScreenNumbers {
  const { texts } = readFields(img, layout);
  const number = (text?: string) => (text === undefined ? undefined : Number(text));
  const toGo = number(texts.toGo);
  const gaps: number[] = [];
  for (let row = 0; row < GAP.rows; row++) {
    if (row === GAP.own) continue;
    const y = GAP.first + row * GAP.step;
    const at = place(layout, "right", box(GAP.x0, y - GAP.half, GAP.x1, y + GAP.half));
    const text = readText(img, at, "light", GAP_FORM)?.text;
    if (!text) continue;
    // The list runs from ahead to behind, so the sign must fit the row
    if ((text[0] === "-") !== row < GAP.own) continue;
    gaps.push(seconds(text.slice(1)) * (text[0] === "-" ? -1 : 1));
  }
  return {
    power: number(texts.power),
    cadence: number(texts.cadence),
    heartRate: number(texts.heartRate),
    speedKmh: number(texts.speed),
    distanceKm: number(texts.distance),
    climbedM: number(texts.climbed),
    elapsedS: texts.elapsed ? seconds(texts.elapsed) : undefined,
    // Without a decimal it can only be metres
    toGoKm: toGo !== undefined && !texts.toGo!.includes(".") && toGo >= 20 ? toGo / 1000 : toGo,
    gradient: readGradient(img, layout),
    gaps,
  };
}

/** Cuts off black edges and the title bar */
function pictureArea(img: Pixels): Box {
  const at = (x: number, y: number) => (y * img.width + x) * 4;
  const light = (x: number, y: number) => Math.max(img.data[at(x, y)]!, img.data[at(x, y) + 1]!, img.data[at(x, y) + 2]!);
  const some = 60;
  const rowDark = (y: number) => Array.from({ length: some }, (_, i) => light(Math.floor(((i + 0.5) / some) * img.width), y)).every((v) => v < 14);
  const colDark = (x: number) => Array.from({ length: some }, (_, i) => light(x, Math.floor(((i + 0.5) / some) * img.height))).every((v) => v < 14);
  let [x0, x1, y0, y1] = [0, img.width - 1, 0, img.height - 1];
  while (y0 < img.height / 4 && rowDark(y0)) y0++;
  while (y1 > (img.height * 3) / 4 && rowDark(y1)) y1--;
  while (x0 < img.width / 4 && colDark(x0)) x0++;
  while (x1 > (img.width * 3) / 4 && colDark(x1)) x1--;
  // A title bar is one flat colour, seen away from its buttons and text
  const flat = (y: number) => {
    const xs = Array.from({ length: 40 }, (_, i) => Math.floor(x0 + (x1 - x0) * (0.2 + (i / 40) * 0.78)));
    const v = xs.map((x) => light(x, y));
    return Math.max(...v) - Math.min(...v) < 5;
  };
  let bar = y0 + 3;
  while (bar < y0 + 80 && flat(bar)) bar++;
  const height = bar - y0;
  return { x0, x1: x1 + 1, y0: height > 15 && height < 80 ? bar : y0, y1: y1 + 1 };
}

/** Tries panel sizes until the numbers read well. Null when this doesn't look like a Zwift ride. */
export function findLayout(img: Pixels): Layout | null {
  const area = pictureArea(img);
  const byHeight = (area.y1 - area.y0) / 1049;
  const byWidth = (area.x1 - area.x0) / 1913;
  const mean = (byHeight + byWidth) / 2;
  const sizes = new Set<number>();
  for (const base of [byHeight, byWidth, mean]) for (const k of [1, 0.985, 1.015, 0.97, 1.03, 0.94, 1.06]) sizes.add(+(base * k).toFixed(4));
  const candidates: { layout: Layout; score: number }[] = [];
  for (const scale of sizes) {
    for (const dy of [0, -4, 4]) {
      const layout = { left: area.x0, right: area.x1, top: area.y0 + dy * scale, scale };
      const { found, error } = readFields(img, layout);
      if (found >= 5) candidates.push({ layout, score: found - error * 8 });
    }
  }
  // The nearby list is the finest print, so it settles a close call
  const finalists = candidates.sort((a, b) => b.score - a.score).slice(0, 8);
  for (const c of finalists) {
    const { gaps, gradient } = readScreen(img, c.layout);
    c.score += gaps.length * 0.3 + (gradient === undefined ? 0 : 0.5);
  }
  return finalists.sort((a, b) => b.score - a.score)[0]?.layout ?? null;
}
