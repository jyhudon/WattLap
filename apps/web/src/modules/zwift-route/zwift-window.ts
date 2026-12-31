/** Turns the shared Zwift window into readings, about one a second. */
import type { Reading } from "@wattlap/zwift-routes";
import { Capture } from "./reader/capture";
import { findLayout, readScreen, type Layout, type ScreenNumbers } from "./reader/read-screen";
import type { Pixels } from "./reader/read-text";

export { canCapture } from "./reader/capture";

export type Problem = "no-numbers" | "no-picture";

const LOST_MS = 4000;
const SEARCH_AGAIN_MS = 5000;
const NO_PICTURE_MS = 6000;
/** After a gap in the pictures, do not guess far ahead */
const MAX_STEP_S = 5;

export class ZwiftWindow {
  onReading: (reading: Reading, seconds: number) => void = () => {};
  onProblem: (problem: Problem) => void = () => {};
  onEnd: () => void = () => {};
  private capture = new Capture();
  private layout?: Layout;
  private lastPicture = 0;
  private lastGood = 0;
  private watch?: ReturnType<typeof setInterval>;

  /** Opens Chrome's window chooser. Throws when nothing is shared. */
  async start(): Promise<void> {
    this.capture.onPicture = (p) => this.look(p);
    this.capture.onEnd = () => {
      if (this.watch) this.onEnd();
    };
    this.lastPicture = this.lastGood = performance.now();
    await this.capture.start();
    this.lastPicture = this.lastGood = performance.now();
    this.watch = setInterval(() => {
      if (performance.now() - this.lastPicture > NO_PICTURE_MS) this.onProblem("no-picture");
    }, 2000);
  }

  stop(): void {
    clearInterval(this.watch);
    this.watch = undefined;
    this.capture.stop();
  }

  private look(picture: Pixels): void {
    const now = performance.now();
    const seconds = Math.min(MAX_STEP_S, (now - this.lastPicture) / 1000);
    this.lastPicture = now;
    let seen = this.layout && readScreen(picture, this.layout);
    // Looking for the panels is slow, so only when they are lost
    if (!readable(seen) && (!this.layout || now - this.lastGood > SEARCH_AGAIN_MS)) {
      this.layout = findLayout(picture) ?? undefined;
      if (this.layout) seen = readScreen(picture, this.layout);
    }
    if (readable(seen)) this.lastGood = now;
    // Menus and pauses hide the numbers. The rider may be standing still, so wait.
    else if (now - this.lastGood > LOST_MS) return this.onProblem("no-numbers");
    this.onReading({ distanceKm: seen?.distanceKm, speedKmh: seen?.speedKmh, power: seen?.power }, seconds);
  }
}

const readable = (s?: ScreenNumbers) => !!s && [s.power, s.speedKmh, s.distanceKm, s.toGoKm].filter((v) => v !== undefined).length >= 2;
