/**
 * The director on the radio, live. Each second it gets the rider's place and
 * power, and answers with what to say now, if anything.
 *
 * Four things want to talk: the road, the workout, the way you ride, and the
 * race. What can't wait goes first. When it has been quiet for a while, the
 * radio looks for something worth saying. In a hard effort it keeps quiet.
 */
import { gapWords, RACE_LINES, seeded, ShoutDeck, SHOUT_BEFORE_END_S, splitSentences } from "@wattlap/course-model";
import type { FitnessSignature } from "@wattlap/core";
import { LiveRace, type RaceEvent, type RaceNow } from "./live-race.js";
import {
  breakWays, gapWays, gradeLine, groupWays, KM_TO_GO, lastsLine, lengthLine, namedWays, PHRASES, rivalWays, steepLine, toGoLine, wattsLine,
  type PhraseList, type RivalList,
} from "./phrases.js";
import type { RideView } from "./guide.js";
import type { RouteStep, RouteWorkout } from "./types.js";

export type RadioKind = "road" | "effort" | "you" | "race" | "coach" | "shout";

export interface RadioMessage {
  kind: RadioKind;
  title: string;
  text: string;
  /** One recording each */
  sentences: string[];
  /** Cuts off what is being said */
  urgent: boolean;
}

export interface RadioOptions {
  /** Sentences that can be spoken. A message with any other is shown but not said. */
  recorded?: (sentence: string) => boolean;
  /** `used` of earlier rides, oldest first. The latest come last. */
  heard?: Iterable<string>;
}

interface Waiting {
  kind: RadioKind;
  title: string;
  /** Lower goes first */
  order: number;
  /** Not worth saying after this, in ride seconds */
  untilS: number;
  say: () => string | undefined;
  urgent?: boolean;
  finish?: boolean;
}

interface Mark {
  km: number;
  kind: RadioKind;
  title: string;
  order: number;
  /** Seconds it stays true */
  waitS: number;
  say: () => string | undefined;
}

const TITLES: Record<RadioKind, string> = { road: "The road", effort: "Your effort", you: "How you ride", race: "Race situation", coach: "Team car", shout: "Team car" };
const QUIET_S: [number, number] = [40, 65];
/** Longer silence while the rider suffers */
const QUIET_HARD_S: [number, number] = [55, 80];
const PAUSE_S = 5;
/** A jump further than this skips what lies between */
const FRESH_KM = 0.2;
/** Silence this close to the line, so that the finish is heard on time */
const LAST_WORDS_KM = 0.12;
const SHOUT_FROM = 1.1;
const SMOOTH_S = 12;
/** The same number this long means that the screen can't be read */
const STUCK_S = 20;

const talkS = (sentences: string[]) => 0.8 + sentences.reduce((sum, s) => sum + 0.25 + 0.35 + s.length / 17, 0);

export class RouteRadio {
  readonly race: LiveRace;
  private random: () => number;
  private decks = new Map<string, string[]>();
  private shouts: ShoutDeck;
  private marks: Mark[];
  private nextMark = 0;
  private waiting: Waiting[] = [];
  private t = 0;
  private freeAt = 0;
  private quietUntil = 30;
  private lastKm?: number;
  private powers: number[] = [];
  private sameFor = 0;
  private stepIndex = -1;
  private stepS = 0;
  private shouted = -1;
  private midSaid = 0;
  private offS = 0;
  private overS = 0;
  private onS = 0;
  private faded = false;
  private saidAt: Record<string, number> = {};
  private eased = -1;
  private low = false;
  private turn = 0;
  private cp: number;
  private recorded: (sentence: string) => boolean;
  /** When each was last heard, higher is later */
  private heard = new Map<string, number>();
  /** What was drawn from the lists in this ride. Keep it for the next ride's `heard`. */
  readonly used: string[] = [];

  constructor(
    private workout: Pick<RouteWorkout, "steps" | "samples" | "km" | "laps" | "story" | "surfaces" | "seed">,
    athlete: FitnessSignature,
    { recorded = () => true, heard = [] }: RadioOptions = {},
  ) {
    this.recorded = recorded;
    [...heard].forEach((text, i) => this.heard.set(text, i + 1));
    this.cp = athlete.CP;
    this.random = seeded(workout.seed ^ 0x7ad10);
    this.shouts = new ShoutDeck(this.random);
    this.race = new LiveRace(workout.steps, athlete.CP, workout.seed, workout.story.map((b) => b.text).join(" "));
    this.marks = this.readRoad();
  }

  get situation(): RaceNow {
    return this.race.state;
  }

  /** What to say now. Call it about once a second with what the guide sees. */
  take(view: RideView, seconds: number): RadioMessage | undefined {
    const { km, step } = view;
    this.t += seconds;
    const moved = this.lastKm === undefined || km > this.lastKm;
    const from = this.lastKm ?? km;
    this.lastKm = km;
    const power = this.readPower(view, seconds);
    const gradePct = this.gradeAt(km);

    this.passMarks(from, km);
    if (view.index !== this.stepIndex) this.newStep(view);
    this.stepS += seconds;
    for (const event of this.race.tick({ km, step, target: view.target, power, gradePct }, seconds)) this.tell(event);
    if (view.done) this.waiting = this.waiting.filter((w) => w.order <= 0);
    else {
      this.watch(view, power, gradePct, seconds, moved);
      const shout = this.shout(view, power);
      if (shout) return shout;
      this.during(view);
    }
    return this.next(view, moved);
  }

  // ── The road ──────────────────────────────────────────────────────────────

  private gradeAt(km: number): number {
    const { samples } = this.workout;
    let [lo, hi] = [0, samples.length - 1];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid]!.km >= km) hi = mid;
      else lo = mid + 1;
    }
    return samples[lo]?.gradientPct ?? 0;
  }

  /** Finds everything worth a word and ties it to a place */
  private readRoad(): Mark[] {
    const { steps, samples, km: total, story, surfaces, laps } = this.workout;
    const marks: Mark[] = [];
    const add = (km: number, order: number, waitS: number, say: Mark["say"], kind: RadioKind = "road", title = TITLES[kind]) =>
      marks.push({ km, order, waitS, say, kind, title });
    /** The place this many planned seconds earlier */
    const ahead = (km: number, s: number) => {
      const i = samples.findIndex((x) => x.km >= km);
      return i > s ? samples[i - s]!.km : 0.02;
    };
    add(0.01, 1, 40, () => this.draw("start"), "race");

    // The course's own lines: about this road, and written for it
    const own = story.filter((b) => b.kind !== "finish");
    for (const b of own) add(Math.max(0.03, b.km), 1, 40, () => b.text, "race", b.title);
    const ownNear = (from: number, to: number) => own.some((b) => b.km >= from - 0.1 && b.km <= to);

    const climbs = steps.filter((s) => s.kind === "climb");
    for (const s of climbs) {
      const from = ahead(s.fromKm, 55);
      const length = s.toKm - s.fromKm;
      if (!ownNear(ahead(s.fromKm, 110), s.fromKm)) {
        add(from, 2, 25, () => {
          const name = s.label === "Climb" ? this.draw("unnamedClimb") : this.pickRecorded(namedWays("climbSoon", s.label), "unnamedClimb");
          return `${name} ${lengthLine(length)} ${gradeLine(s.gradePct ?? 3)} ${this.draw("climbReady")}`;
        }, "road", s.label);
      }
      if (s === climbs.at(-1) && climbs.length > 1) add(s.fromKm + Math.min(0.15, length / 3), 3, 30, () => this.draw("lastClimb"), "road", s.label);
      if (length > 1.6) add(s.fromKm + length / 2, 4, 25, () => this.draw("halfway"), "road", s.label);
      if (length > 0.8) add(s.toKm - 0.2, s.watts > this.cp * SHOUT_FROM ? 9 : 1, 10, () => this.draw("nearTop"), "effort", s.label);
      add(s.toKm + 0.01, 3, 14, () => this.draw("top"), "road", s.label);
    }
    for (const s of steps.filter((x) => x.kind === "sprint")) {
      if (ownNear(ahead(s.fromKm, 100), s.fromKm)) continue;
      add(ahead(s.fromKm, 32), 1, 14, () => `${this.pickRecorded(namedWays("sprintSoon", s.label), "unnamedSprint")} ${this.draw("sprintSoon")}`, "road", s.label);
    }

    // Shape of the road, on 100 m pieces
    const grade: number[] = [];
    const count = Math.floor(total * 10);
    const height = (km: number) => samples[Math.min(samples.length - 1, this.indexAt(km))]!.heightM;
    for (let i = 0; i < count; i++) grade.push(height((i + 1) / 10) - height(i / 10));
    const onClimb = (km: number) => climbs.some((c) => km > c.fromKm && km < c.toKm);
    const runs = (test: (g: number, km: number) => boolean, minKm: number, bridge: number) => {
      const found: Array<[number, number]> = [];
      let [from, gap] = [-1, 0];
      for (let i = 0; i <= count; i++) {
        if (i < count && test(grade[i]!, i / 10)) {
          if (from < 0) from = i;
          gap = 0;
        } else if (from >= 0 && (++gap > bridge || i === count)) {
          const end = i - gap + 1;
          if ((end - from) / 10 >= minKm) found.push([from / 10, end / 10]);
          [from, gap] = [-1, 0];
        }
      }
      return found;
    };
    for (const [a, b] of runs((g, km) => g < -2 && !onClimb(km), 0.7, 2)) {
      add(a + 0.05, 3, 20, () => this.draw("descent"));
      if (b - a > 2) add((a + b) / 2, 5, 30, () => this.draw("longDescent"));
      if (b < total - 0.5) add(b, 5, 15, () => this.draw("bottom"));
    }
    for (const c of climbs) {
      const steep = Math.max(7, (c.gradePct ?? 0) * 1.45);
      const parts = runs((g, km) => km >= c.fromKm && km < c.toKm && g >= steep, 0.2, 0);
      for (const [a, b] of parts.slice(0, 2)) {
        const pct = (height(b) - height(a)) / (b - a) / 10;
        add(a, 2, 15, () => `${steepLine(pct)} ${this.draw("steep")}`, "road", c.label);
        if (b < c.toKm - 0.4) add(b + 0.02, 5, 15, () => this.draw("eases"), "road", c.label);
      }
    }
    for (const [a, b] of runs((g, km) => Math.abs(g) < 1 && !onClimb(km), 2.5, 2)) {
      if (!ownNear(a - 0.5, a + 1)) add(a + 0.2, 6, 60, () => this.draw("flat"));
      void b;
    }

    for (const s of surfaces ?? []) {
      const rough = ({ dirt: "gravel", gravel: "gravel", cobbles: "cobbles", wood: "wood", brick: "brick", grass: "grass", snow: "snow" } as const)[s.type.toLowerCase() as "dirt"];
      if (!rough) continue;
      const long = s.toKm - s.fromKm;
      if (rough === "gravel") {
        if (long > 0.3) add(ahead(s.fromKm, 35), 1, 15, () => `${this.draw("gravelSoon")} ${lengthLine(long)}`);
        add(s.fromKm + 0.02, 1, 20, () => this.draw("gravel"));
        if (long > 1.2) add((s.fromKm + s.toKm) / 2, 4, 40, () => this.draw("gravelMid"));
        add(s.toKm + 0.02, 1, 20, () => this.draw("gravelEnd"));
      } else {
        add(s.fromKm + 0.02, 3, 12, () => this.draw(rough));
        if (long > 0.5) add(s.toKm + 0.02, 5, 12, () => this.draw("roughEnd"));
      }
    }
    for (const k of KM_TO_GO) if (k < total * 0.8) add(total - k, k <= 5 ? 1 : 4, k <= 5 ? 12 : 30, () => toGoLine(k), "race");
    for (let lap = 1; lap < laps; lap++) add((total / laps) * lap + 0.05, 1, 30, () => this.draw(lap === laps - 1 ? "lastLap" : "lap"), "race");
    return marks.filter((m) => m.km < total).sort((a, b) => a.km - b.km);
  }

  private indexAt(km: number): number {
    const { samples } = this.workout;
    let [lo, hi] = [0, samples.length - 1];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid]!.km >= km) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  private passMarks(from: number, km: number): void {
    // Joined halfway, or moved forward by hand
    if (km - from > FRESH_KM || (this.nextMark === 0 && km > FRESH_KM && from === km)) {
      while (this.marks[this.nextMark] && this.marks[this.nextMark]!.km < km - FRESH_KM) this.nextMark++;
    }
    for (let m = this.marks[this.nextMark]; m && m.km <= km; m = this.marks[++this.nextMark]) {
      if (km - m.km < FRESH_KM) this.want(m.kind, m.order, m.waitS, m.say, m.title);
    }
  }

  // ── The workout ───────────────────────────────────────────────────────────

  private newStep({ step, index, next, leftKm }: RideView): void {
    const before = this.workout.steps[this.stepIndex];
    const jumped = this.stepIndex >= 0 && index !== this.stepIndex + 1;
    this.stepIndex = index;
    this.stepS = this.offS = this.overS = this.onS = this.midSaid = 0;
    this.faded = false;
    void next;
    void leftKm;
    if (jumped || !before) return;
    const watts = () => `${wattsLine(step.watts)} ${lastsLine(step.seconds)}`;
    if (step.kind === "sprint") this.want("effort", 0, 5, () => this.draw("sprintGo"), step.label, true);
    else if (step.kind === "attack") this.want("effort", 0, 8, () => `${this.draw("attackNow")} ${watts()}`, step.label);
    else if (step.kind === "climb") this.want("effort", 1, 12, () => `${this.draw("climbStart")} ${watts()}`, step.label);
    else if (before.kind === "sprint" && this.workout.km - step.fromKm > 0.5) this.want("effort", 2, 10, () => this.draw("sprintDone"), step.label);
    else if (before.kind === "road" && Math.abs(step.watts - before.watts) >= this.cp * 0.08) {
      const list = step.watts > before.watts ? "harder" : step.watts < this.cp * 0.65 ? "recover" : "easier";
      this.want("effort", 3, 14, () => `${this.draw(list)} ${step.seconds > 50 ? watts() : wattsLine(step.watts)}`);
    }
  }

  private secondsLeft(view: RideView): number {
    const planned = this.indexAt(view.step.toKm) - this.indexAt(view.km);
    return view.speedKmh && view.speedKmh > 3 ? (view.leftKm / view.speedKmh) * 3600 : planned;
  }

  private shout(view: RideView, power: number | undefined): RadioMessage | undefined {
    const { step, index, target } = view;
    if (this.shouted === index || step.kind === "sprint" || step.kind === "road" || view.target <= this.cp * SHOUT_FROM) return;
    const left = this.secondsLeft(view);
    if (left > SHOUT_BEFORE_END_S || this.stepS < 15) return;
    this.shouted = index;
    if (left < 4 || (power !== undefined && power < target * 0.8)) return;
    const text = this.shouts.next(step.watts / this.cp);
    return this.send({ kind: "shout", title: step.label, text, sentences: [text], urgent: true }, view);
  }

  /** A word in the middle of a long effort, and a warning before one */
  private during(view: RideView): void {
    const { step, next } = view;
    if (step.kind !== "road" && step.seconds > 100 && this.stepS > 45 + this.midSaid * 75 && this.secondsLeft(view) > 25) {
      this.midSaid++;
      if (this.midSaid > 0) this.want("effort", 4, 20, () => this.draw("midEffort"), step.label);
    }
    if (next?.kind === "attack" && this.secondsLeft(view) < 20 && !this.saidRecently("ready", 60)) {
      this.saidAt.ready = this.t;
      this.want("effort", 2, 10, () => this.draw("getReady"), next.label);
    }
  }

  // ── The rider ─────────────────────────────────────────────────────────────

  private readPower({ power }: RideView, seconds: number): number | undefined {
    const last = this.powers.at(-1);
    this.sameFor = power !== undefined && power === last ? this.sameFor + seconds : 0;
    if (power === undefined) this.powers = [];
    else this.powers = [...this.powers.slice(1 - SMOOTH_S), power];
    if (power === undefined || (power > 0 && this.sameFor > STUCK_S)) return undefined;
    return this.powers.reduce((a, b) => a + b, 0) / this.powers.length;
  }

  private saidRecently(what: string, seconds: number): boolean {
    return this.saidAt[what] !== undefined && this.t - this.saidAt[what]! < seconds;
  }

  private watch(view: RideView, power: number | undefined, gradePct: number, seconds: number, moved: boolean): void {
    const { step, index, target, reserve } = view;
    const once = (what: string, every: number, order: number, wait: number, list: PhraseList) => {
      if (this.saidRecently(what, every)) return false;
      this.saidAt[what] = this.t;
      this.want("you", order, wait, () => this.draw(list));
      return true;
    };
    if (view.eased && this.eased !== index) {
      this.eased = index;
      once("lowered", 120, 1, 15, "lowered");
    }
    if (reserve < 0.25 && !this.low) {
      this.low = true;
      once("tank", 240, 2, 20, "lowTank");
    } else if (this.low && reserve > 0.85) {
      this.low = false;
      once("tank", 120, 5, 40, "fullTank");
    }
    if (power === undefined || !moved || this.stepS < SMOOTH_S || step.kind === "sprint") return;
    const ratio = power / target;
    const real = target >= this.cp * 0.85;
    // Rolling downhill is not fading
    if (!real && gradePct < -1.5) {
      this.offS = this.overS = this.onS = 0;
      return;
    }
    const low = ratio < (real ? 0.9 : 0.75);
    const high = ratio > (real ? 1.13 : 1.3);
    this.offS = low ? this.offS + seconds : 0;
    this.overS = high ? this.overS + seconds : 0;
    this.onS = low || high ? 0 : this.onS + seconds;
    if (this.offS > (real ? 8 : 25) && once("fading", real ? 60 : 150, real ? 1 : 5, 8, real ? "fading" : "fadingEasy")) this.faded = real;
    else if (this.faded && this.onS > 8) {
      this.faded = false;
      once("backOn", 45, 2, 10, "backOn");
    }
    if (this.overS > 12 && this.secondsLeft(view) > 45) once("tooHard", 120, 2, 10, "tooHard");
  }

  // ── The race ──────────────────────────────────────────────────────────────

  private tell(event: RaceEvent): void {
    const { rival, second, breakSize, groupSize } = this.race.state;
    const lists: Partial<Record<RaceEvent, [PhraseList, number, number]>> = {
      catch_near: ["catchNear", 1, 15], caught: ["caught", 1, 30], not_caught: ["notCaught", 2, 30], held: ["held", 2, 20], lost_group: ["lostGroup", 1, 12],
      back_in_group: ["backIn", 1, 20], clear: ["clear", 0, 20], reeled_in: ["reeled", 1, 25], win_alone: ["winAlone", 0, 60], win_sprint: ["winSprint", 0, 60],
      second_place: ["secondPlace", 0, 60], third_place: ["thirdPlace", 0, 60], behind_finish: ["behindFinish", 0, 60], break_wins: ["breakWins", 0, 60],
    };
    const simple = lists[event];
    if (simple) {
      this.want("race", simple[1], simple[2], () => this.draw(simple[0]));
      if (this.race.state.phase === "finished") Object.assign(this.waiting.at(-1)!, { finish: true, urgent: true });
    }
    else if (event === "break_goes") this.want("race", 1, 60, () => `${this.one(breakWays(breakSize))} ${this.draw("breakGoes")}`);
    else if (event === "attack") this.want("race", 2, 15, () => this.one(rivalWays("attack", this.random() < 0.6 || !second ? rival : second)));
    else if (event === "second_dropped") this.want("race", 2, 30, () => `${this.droppedLine()} ${groupSize ? this.one(groupWays(groupSize)) : ""}`.trim());
  }
  private lastSecond?: string;
  private droppedLine = () => this.one(rivalWays("dropped", this.lastSecond!));

  private raceTalk(): string | undefined {
    const { phase, aheadS, leadS, trend, rival, second } = this.race.state;
    const numbers = this.turn % 2 === 0;
    if (phase === "bunch") return this.draw("bunchTalk");
    if (phase === "away") return numbers ? `${this.one(gapWays.lead(gapWords(leadS)))} ${this.random() < 0.5 ? this.draw("awayTalk") : ""}`.trim() : this.draw("awayTalk");
    if (phase === "break" || phase === "behind") {
      if (!numbers) return phase === "behind" ? this.draw("behindTalk") : this.random() < 0.5 ? this.draw("chaseTalk") : this.drawFrom("breakColour", RACE_LINES.breakColour);
      const way = trend > 0 ? "up" : trend < 0 ? "down" : "hold";
      const talk = { up: "trendUp", down: "trendDown", hold: "trendFlat" } as const;
      return `${this.one(gapWays[way](gapWords(aheadS)))} ${this.draw(talk[way])}`;
    }
    if (!numbers) return this.random() < 0.5 ? this.draw("groupTalk") : this.drawFrom("groupColour", RACE_LINES.groupColour);
    const moods: RivalList[] = ["strong", "tired", "hiding", "pace", "sprinter"];
    const who = second && this.random() < 0.4 ? second : rival;
    return this.drawFrom(`rival ${who}`, moods.flatMap((m) => rivalWays(m, who)));
  }

  // ── Who speaks ────────────────────────────────────────────────────────────

  private want(kind: RadioKind, order: number, waitS: number, say: Waiting["say"], title = TITLES[kind], urgent = false): void {
    this.waiting.push({ kind, order, title, say, urgent, untilS: this.t + waitS });
  }

  private next(view: RideView, moved: boolean): RadioMessage | undefined {
    this.lastSecond = this.race.state.second ?? this.lastSecond;
    this.waiting = this.waiting.filter((w) => w.untilS >= this.t);
    // Nothing may hold up the finish
    const finish = this.waiting.find((w) => w.finish);
    if (finish) return this.speak(finish, view);
    if (this.workout.km - view.km < LAST_WORDS_KM) return;
    const urgent = this.waiting.find((w) => w.urgent);
    if (urgent) return this.speak(urgent, view);
    if (this.t < this.freeAt) return;
    // Keep the air free for the shout at the end of a hard effort
    const hard = !view.done && view.target > this.cp * 1.05;
    const shoutComing = hard && view.step.kind !== "road" && this.shouted !== view.index && view.target > this.cp * SHOUT_FROM && this.secondsLeft(view) < SHOUT_BEFORE_END_S + 6;
    if (shoutComing) return;
    const first = this.waiting.sort((a, b) => a.order - b.order || a.untilS - b.untilS)[0];
    if (first && (first.order <= 3 || this.t > this.freeAt + 6)) return this.speak(first, view);
    if (view.done || !moved || this.t < this.quietUntil) return;
    return this.speak(this.filler(hard), view);
  }

  /** Something for a silence */
  private filler(hard: boolean): Waiting {
    this.turn++;
    const entry = (kind: RadioKind, say: Waiting["say"]): Waiting => ({ kind, order: 9, title: TITLES[kind], untilS: this.t, say });
    if (hard) return this.onS > 25 && this.turn % 2 ? entry("you", () => this.draw("steady")) : entry("effort", () => this.draw("midEffort"));
    const onTarget = this.onS > 40 && !this.saidRecently("steady", 280);
    if (onTarget) {
      this.saidAt.steady = this.t;
      return entry("you", () => this.draw("steady"));
    }
    if (!this.saidRecently("coach", 260)) {
      this.saidAt.coach = this.t;
      return entry("coach", () => this.draw(this.random() < 0.75 ? "coach" : "legsTalk"));
    }
    return entry("race", () => this.raceTalk());
  }

  private speak(w: Waiting, view: RideView): RadioMessage | undefined {
    this.waiting = this.waiting.filter((x) => x !== w);
    const text = w.say();
    if (!text) return;
    return this.send({ kind: w.kind, title: w.title, text, sentences: splitSentences(text), urgent: !!w.urgent }, view);
  }

  private send(message: RadioMessage, view: RideView): RadioMessage {
    const voiced = message.sentences.every(this.recorded);
    const long = voiced ? talkS(message.sentences) : 2;
    this.freeAt = this.t + long + PAUSE_S;
    const [a, b] = !view.done && view.target > this.cp * 1.05 ? QUIET_HARD_S : QUIET_S;
    this.quietUntil = this.t + long + a + this.random() * (b - a);
    return voiced ? message : { ...message, sentences: [] };
  }

  private one = (ways: string[]): string => ways[Math.floor(this.random() * ways.length)]!;

  private pickRecorded(ways: string[], otherwise: PhraseList): string {
    const possible = ways.filter(this.recorded);
    return possible.length ? this.one(possible) : this.draw(otherwise);
  }

  private draw(key: PhraseList): string {
    return this.drawFrom(key, PHRASES[key]);
  }

  private drawFrom(key: string, list: readonly string[]): string {
    let deck = this.decks.get(key);
    if (!deck?.length) {
      deck = list.map((x) => [this.random() - (this.heard.get(x) ?? 0), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
      this.decks.set(key, deck);
    }
    const pick = deck.pop()!;
    this.used.push(pick);
    return pick;
  }
}

export type { RouteStep };
