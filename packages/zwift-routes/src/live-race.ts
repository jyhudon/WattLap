/**
 * The race on a Zwift route, decided by how the rider rides.
 *
 * The plan gives the race its shape: a break goes early, a hard effort brings
 * it back, and another one decides. Riding the targets follows that plan.
 * Fading costs seconds and a little extra wins some. Nothing is decided before
 * it is ridden, so the radio and the screen always agree with the legs.
 */
import { RIVALS, seeded } from "@wattlap/course-model";
import type { RouteStep } from "./types.js";

/** bunch: all together. break: riders are away. group: you are in the front group. behind: you lost it. away: you lead alone. */
export type RacePhase = "bunch" | "break" | "group" | "behind" | "away" | "finished";

export interface RaceNow {
  phase: RacePhase;
  /** Seconds to the riders in front: the break, or the front group when you are behind it */
  aheadS: number;
  /** Seconds to the riders behind you, when you are away */
  leadS: number;
  /** Which way the gap has been going in the last half minute: 1 grows, -1 shrinks */
  trend: -1 | 0 | 1;
  /** Riders in the front group, you included */
  groupSize: number;
  breakSize: number;
  /** The rival to beat, such as "The Norwegian" */
  rival: string;
  /** Another rider in the front group, until dropped */
  second?: string;
  /** How it ended, once finished */
  result?: RaceEvent;
}

export type RaceEvent =
  | "break_goes"
  | "catch_near"
  | "caught"
  | "not_caught"
  | "attack"
  | "held"
  | "second_dropped"
  | "lost_group"
  | "back_in_group"
  | "clear"
  | "reeled_in"
  | "win_alone"
  | "win_sprint"
  | "second_place"
  | "third_place"
  | "behind_finish"
  | "break_wins";

export interface RaceTick {
  km: number;
  step: RouteStep;
  target: number;
  /** Left out when it can't be read */
  power?: number;
  gradePct: number;
}

/** Seconds won or lost per second of riding, for each part of the target */
const SWING = 0.5;
/** Nobody rides exactly on target */
const SLACK = 0.04;
const MOST_WON = 0.08;
const MOST_LOST = 0.4;
/** What holding the target wins back each second when something has to be closed */
const CLOSING = 0.1;
const LEAD_GROWS = 0.04;
/** So many seconds lost in the front group and the wheel is gone */
const SNAP_S = 4;
const MOST_BEHIND_S = 240;
const GROUP_SIZES = [15, 12, 10, 8, 6, 5, 4, 3];
const BREAK_SIZES = [3, 4, 5, 6];
const TREND_S = 30;
const FINAL_KM = 0.4;
const JOIN_KM = 0.5;

/** How much a second of this step counts. Nobody loses a race while rolling downhill. */
function weight(target: number, cp: number, gradePct: number): number {
  const share = target / cp;
  if (share >= 0.9) return 1;
  if (gradePct < -1.5) return 0;
  return share >= 0.75 ? 0.5 : 0.15;
}

export class LiveRace {
  private now: RaceNow;
  private goKm: number;
  private peakKm: number;
  private peakS: number;
  private catchStep?: RouteStep;
  private decisive?: RouteStep;
  /** What the rider won (below zero) or lost on the plan, in seconds */
  private swing = 0;
  private debt = 0;
  private started = false;
  private near = false;
  private sizeIndex = 0;
  private strongRival: boolean;
  private history: number[] = [];
  private effort?: { step: RouteStep; done: number; asked: number };
  private final = { done: 0, asked: 0 };
  private lastKm = 0;

  constructor(
    private steps: RouteStep[],
    private cp: number,
    seed: number,
    /** Text that may name the rival, such as the course's own story */
    storyText = "",
  ) {
    const random = seeded(seed ^ 0x5eed);
    const total = steps.at(-1)!.toKm;
    const hard = steps.filter((s) => s.kind !== "road" && s.toKm < total - 0.05);
    const cost = (s: RouteStep) => s.seconds * Math.max(0.05, s.watts / cp - 0.7);
    const costliest = (list: RouteStep[]) => list.sort((a, b) => cost(b) - cost(a));
    const inside = (from: number, to: number) => hard.filter((s) => s.toKm > total * from && s.toKm < total * to);
    const catchable = inside(0.38, 0.75).length ? inside(0.38, 0.75) : inside(0.25, 0.9);
    this.catchStep = costliest(catchable).slice(0, 2)[Math.floor(random() * Math.min(2, catchable.length))];
    const catchKm = this.catchStep?.toKm ?? total * 0.65;
    this.decisive = costliest(hard.filter((s) => s.fromKm > catchKm + 0.3))[0];
    this.goKm = Math.min(total * (0.04 + random() * 0.04), 4);
    const turnKm = this.catchStep?.fromKm ?? catchKm * 0.9;
    this.peakKm = this.goKm + (turnKm - this.goKm) * (0.45 + random() * 0.2);
    this.peakS = Math.min(230, Math.max(50, total * (1.8 + random() * 1.6)));
    this.strongRival = random() < 0.4;
    const named = RIVALS.find((r) => storyText.includes(r.split(" ").at(-1)!));
    const others = RIVALS.filter((r) => r !== named).sort(() => random() - 0.5);
    this.now = {
      phase: "bunch",
      aheadS: 0,
      leadS: 0,
      trend: 0,
      groupSize: 0,
      breakSize: BREAK_SIZES[Math.floor(random() * BREAK_SIZES.length)]!,
      rival: named ?? others.pop()!,
      second: others.pop()!,
    };
  }

  get state(): RaceNow {
    return { ...this.now };
  }

  /** The planned gap of the break at this place */
  private plannedGap(km: number): number {
    const from = this.catchStep?.fromKm ?? 0;
    const to = this.catchStep?.toKm ?? this.steps.at(-1)!.toKm * 0.65;
    const points: Array<[number, number]> = [[this.goKm, 5], [this.peakKm, this.peakS], [Math.max(from, this.peakKm + 0.01), 20], [to, 0]];
    for (let i = 1; i < points.length; i++) {
      const [[a, x], [b, y]] = [points[i - 1]!, points[i]!];
      if (km < b) return x + ((y - x) * Math.max(0, km - a)) / Math.max(0.01, b - a);
    }
    return 0;
  }

  /** A ride that starts halfway finds the race as planned for that place, without hearing what came before */
  private join(km: number): void {
    this.started = true;
    if (km < this.goKm + JOIN_KM) return;
    const gap = this.plannedGap(km);
    Object.assign(this.now, gap > 0 || km < this.peakKm ? { phase: "break", aheadS: gap } : { phase: "group", groupSize: GROUP_SIZES[0]! });
    this.near = gap < 22;
  }

  /** Call about once a second while the rider moves */
  tick({ km, step, target, power, gradePct }: RaceTick, seconds: number): RaceEvent[] {
    const { now } = this;
    if (now.phase === "finished") return [];
    const events: RaceEvent[] = [];
    const total = this.steps.at(-1)!.toKm;
    if (!this.started) this.join(km);
    const moved = km > this.lastKm;
    this.lastKm = km;

    // What the legs did just now, in seconds lost (above zero) or won
    let off = 0;
    if (power !== undefined && moved) {
      const raw = Math.max(-MOST_LOST, Math.min(MOST_WON, power / target - 1));
      off = Math.abs(raw) <= SLACK ? 0 : raw;
      if (total - km < FINAL_KM) {
        this.final.done += power * seconds;
        this.final.asked += target * seconds;
      }
    }
    const lost = -off * SWING * weight(target, this.cp, gradePct) * seconds;
    const closing = moved && lost <= 0 ? CLOSING * seconds - lost : -lost;

    const hard = step.kind !== "road" && step.watts >= this.cp * 0.85;
    const before = this.effort;
    if (hard && before?.step !== step) this.effort = { step, done: 0, asked: 0 };
    if (!hard) this.effort = undefined;
    if (this.effort && power !== undefined) {
      this.effort.done += power * seconds;
      this.effort.asked += target * seconds;
    }
    const ended = before && this.effort !== before ? before : undefined;
    const started = this.effort && this.effort !== before;

    switch (now.phase) {
      case "bunch":
        if (km >= this.goKm) {
          now.phase = "break";
          events.push("break_goes");
        }
        break;
      case "break": {
        const planned = this.plannedGap(km);
        if (planned > 0) this.swing = Math.max(-60, Math.min(MOST_BEHIND_S, this.swing + lost));
        else this.swing -= closing;
        now.aheadS = Math.max(0, Math.min(MOST_BEHIND_S, planned + this.swing));
        if (!this.near && km > this.peakKm && now.aheadS < 22 && now.aheadS > 4) {
          this.near = true;
          events.push("catch_near");
        }
        // The planned effort is over and they are still out there
        if (ended?.step === this.catchStep && ended && now.aheadS > 3) events.push("not_caught");
        if (km > this.peakKm && now.aheadS <= 1) {
          now.phase = "group";
          now.aheadS = 0;
          this.debt = 0;
          now.groupSize = GROUP_SIZES[0]!;
          events.push("caught");
        }
        break;
      }
      case "group":
        if (started) events.push("attack");
        this.debt = this.effort || ended ? Math.max(0, this.debt + lost) : Math.max(0, this.debt - closing);
        if (this.debt >= SNAP_S) {
          now.phase = "behind";
          now.aheadS = this.debt;
          events.push("lost_group");
        } else if (ended) {
          this.debt = 0;
          this.sizeIndex = Math.min(GROUP_SIZES.length - 1, this.sizeIndex + (ended.step === this.decisive ? 3 : 1));
          now.groupSize = GROUP_SIZES[this.sizeIndex]!;
          const ratio = ended.asked > 0 ? ended.done / ended.asked : 0;
          if (ended.step === this.decisive && ratio >= (this.strongRival ? 1.03 : 0.97)) {
            now.phase = "away";
            now.leadS = 6;
            events.push("clear");
          } else if (now.second && ratio >= 0.95) {
            now.second = undefined;
            events.push("second_dropped");
          } else events.push("held");
        }
        break;
      case "behind":
        now.aheadS = Math.min(MOST_BEHIND_S, now.aheadS - closing);
        if (now.aheadS <= 1) {
          now.phase = "group";
          now.aheadS = this.debt = 0;
          events.push("back_in_group");
        }
        break;
      case "away":
        now.leadS = Math.min(60, now.leadS + (lost > 0 ? -lost : moved ? LEAD_GROWS * seconds - lost : 0));
        if (now.leadS <= 0) {
          now.phase = "group";
          now.leadS = this.debt = 0;
          now.groupSize = 3;
          events.push("reeled_in");
        }
        break;
    }

    const gap = now.phase === "away" ? now.leadS : now.aheadS;
    this.history.push(gap);
    if (this.history.length > TREND_S) this.history.shift();
    if (events.length) this.history = [gap];
    const change = gap - this.history[0]!;
    now.trend = Math.abs(change) < 1 ? 0 : change > 0 ? 1 : -1;

    if (km >= total - 0.01) {
      now.result = this.result();
      events.push(now.result);
      now.phase = "finished";
    }
    return events;
  }

  private result(): RaceEvent {
    const { phase } = this.now;
    if (phase === "away") return "win_alone";
    if (phase === "behind") return "behind_finish";
    if (phase === "break" || phase === "bunch") return "break_wins";
    // Power that could not be read neither wins nor loses
    const sprint = this.final.asked > 0 ? this.final.done / this.final.asked : 0.9;
    return sprint >= 0.97 ? "win_sprint" : sprint >= 0.8 ? "second_place" : "third_place";
  }
}
