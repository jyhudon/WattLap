/**
 * Companion clock: follows a ride done in another app.
 *
 * Time is computed from saved timestamps, never by counting ticks, so it stays
 * right when the tab sleeps or the page reloads.
 */
import type { PositionSource, RideState } from "./types.js";

export interface ClockSnapshot {
  /** Course seconds reached when the clock last started or stopped */
  baseS: number;
  /** Wall time (ms) when it last started, or null when stopped */
  runningSinceMs: number | null;
  started: boolean;
}

export class CompanionClock implements PositionSource {
  private snap: ClockSnapshot;

  constructor(
    private readonly totalSeconds: number,
    snapshot?: ClockSnapshot,
    private readonly now: () => number = Date.now,
  ) {
    this.snap = snapshot ? { ...snapshot } : { baseS: 0, runningSinceMs: null, started: false };
  }

  start(): void {
    this.snap = { baseS: 0, runningSinceMs: this.now(), started: true };
  }

  pause(): void {
    this.snap = { ...this.snap, baseS: this.second(), runningSinceMs: null };
  }

  resume(): void {
    if (this.current().state === "paused") this.snap = { ...this.snap, runningSinceMs: this.now() };
  }

  nudge(seconds: number): void {
    this.jumpTo(this.second() + seconds);
  }

  jumpTo(second: number): void {
    const running = this.snap.runningSinceMs !== null;
    this.snap = {
      ...this.snap,
      baseS: Math.min(this.totalSeconds, Math.max(0, second)),
      runningSinceMs: running ? this.now() : null,
    };
  }

  current(): { state: RideState; second: number } {
    const second = this.second();
    let state: RideState = "ready";
    if (this.snap.started) {
      state = second >= this.totalSeconds ? "finished" : this.snap.runningSinceMs === null ? "paused" : "riding";
    }
    return { state, second };
  }

  snapshot(): ClockSnapshot {
    return { ...this.snap };
  }

  private second(): number {
    const { baseS, runningSinceMs } = this.snap;
    const extra = runningSinceMs === null ? 0 : Math.max(0, (this.now() - runningSinceMs) / 1000);
    return Math.min(this.totalSeconds, baseS + extra);
  }
}
