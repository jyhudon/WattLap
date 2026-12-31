/**
 * A race that unfolds during the ride. See specs/COURSE_VIEW_SPEC.md section 7.
 *
 * The plan comes first: who goes away, when they are caught, and how it ends.
 * Its turning points are real hard efforts of the workout. What the radio says
 * is then read from the state of the race at that second, so it always agrees.
 * The riders are invented. Nothing here depends on the rider's real power.
 */
import type { CourseFeature, CourseSample } from "./types.js";

export type RaceEnding = "solo" | "sprint" | "chase" | "survivor";

export interface Effort {
  startS: number;
  endS: number;
  /** Work above threshold, in joules */
  cost: number;
}

/** break: riders ahead of the bunch. group: you are in the front. behind: riders ahead of your group. away: you lead alone. */
export type RacePhase = "bunch" | "break" | "group" | "survivor" | "behind" | "away";

export interface RaceState {
  phase: RacePhase;
  /** Seconds to whoever is ahead, or behind you when away */
  gapS: number;
  growing: boolean;
}

export interface RaceLineSlot {
  atS: number;
  latestS: number;
  /** Lower goes first when two want the same moment */
  order: number;
  say: (atS: number) => string;
}

export interface RaceStory {
  ending: RaceEnding;
  goS: number;
  catch: Effort;
  decisive?: Effort;
  stateAt: (s: number) => RaceState;
  slots: RaceLineSlot[];
  /** For a silence at this second */
  filler: (s: number) => string;
  /** For an attack, surge, chase or sprint that the engine put in the workout */
  action: (s: number, category: string) => string;
  result: string;
}

const NEWS_S = 270;
const RIVALS = [
  "The Dutchman", "The big Belgian", "The Italian", "The Dane", "The Norwegian", "The Frenchman", "The Spaniard", "The Australian",
];
const NUMBERS: Record<number, string> = {
  3: "Three", 4: "Four", 5: "Five", 6: "Six", 8: "Eight", 10: "Ten", 12: "Twelve", 15: "Fifteen",
};
const BREAK_SIZES = [3, 4, 5, 6];
const MAX_LEAD_S = 40;
const GROUP_SIZES = [15, 12, 10, 8, 6, 5, 4, 3];
const GAPS: Array<[number, string]> = [
  [5, "five seconds"], [10, "ten seconds"], [15, "fifteen seconds"], [20, "twenty seconds"], [30, "thirty seconds"],
  [40, "forty seconds"], [50, "fifty seconds"], [60, "one minute"], [75, "one fifteen"], [90, "one thirty"], [120, "two minutes"],
  [150, "two thirty"], [180, "three minutes"], [210, "three thirty"], [240, "four minutes"],
];

/** Sentences that need a value. Every combination has its own recording. */
const withGap = {
  up: (g: string) => `The gap is ${g} and growing.`,
  down: (g: string) => `The gap is down to ${g}.`,
  hold: (g: string) => `The gap is ${g}.`,
  lead: (g: string) => `You have ${g}.`,
};
const withRival = {
  attack: (r: string) => `${r} attacks!`,
  dropped: (r: string) => `${r} is dropped.`,
  flat: (r: string) => `${r} has a flat tyre.`,
  strong: (r: string) => `${r} looks strong today.`,
  tired: (r: string) => `${r} is suffering.`,
  hiding: (r: string) => `${r} is hiding at the back.`,
  away: (r: string) => `${r} has slipped away.`,
  pace: (r: string) => `${r} is lifting the pace.`,
  sprinter: (r: string) => `${r} is fast in a sprint.`,
};
const withNumber = {
  clear: (n: string) => `${n} riders have gone clear.`,
  left: (n: string) => `${n} of you left in front.`,
};

/** Each entry is one message, or the end of one */
const LINES = {
  early: ["Everybody wants to be in the break today.", "Long way to go. Stay near the front.", "The bunch is nervous. Stay out of trouble."],
  letGo: ["Let them go.", "No big names in there. Let them go.", "That suits us. Let them work."],
  up: ["Nobody panics.", "That's fine for now.", "Save your legs."],
  down: ["It's coming back.", "They're getting tired up there.", "The bunch is working well."],
  breakColour: [
    "The bunch is riding steady. Enjoy it while it lasts.",
    "Crash at the back of the bunch. You're fine, keep riding.",
    "The break is still working together. We wait.",
    "The other teams are looking at each other. Let them.",
    "There's a split at the back. You're on the right side of it.",
    "Somebody is testing their legs. Not us, not yet.",
    "Drink something while it's quiet.",
    "Stay near the front. That's all I ask.",
  ],
  planCatch: ["That's where we bring them back."],
  planAttack: ["That's where we go."],
  planClose: ["That's where we close it."],
  planFollow: ["That's where they will attack."],
  nextHard: ["The next hard one."],
  listen: ["Listen.", "Okay, here's the plan."],
  catchNow: ["Full gas now. Bring them back.", "We see them. Close it down."],
  caught: ["That's it, the break is caught. Now the race starts.", "We have them. All back together."],
  caughtButOne: ["The break is caught. All but one.", "We have them, but one rider is still out there."],
  held: ["Good. You're still there.", "Good work. You're on the right wheel.", "That hurt them more than you."],
  follow: ["Get on that wheel.", "Go with it.", "Don't let that one go."],
  noWait: ["We don't wait.", "Keep riding."],
  watch: ["Watch that one.", "Stay on that wheel."],
  tiredTail: ["Remember that.", "Now you know who to attack."],
  attackNow: ["This is it. Go, go, go!", "Go now! Give it everything."],
  clear: ["You're clear! Nobody on your wheel.", "You've got them! You're alone in front."],
  lead: ["Don't look back.", "Keep the pressure on.", "They're not working together behind.", "Stay smooth, stay low."],
  closeNow: ["Close that gap now.", "This is the moment. Get across."],
  across: ["You're across! Well done.", "You're there. Take a breath."],
  lastCaught: ["That's the last one caught. Now it's between you.", "You have the last one. Now it's between you."],
  behind: ["We can close that.", "Stay calm and keep riding.", "Don't panic. The road is long enough."],
  push: ["Push here. They have to hurt too.", "Again. Make them chase."],
  surge: ["The pace lifts. Hold the wheel.", "Surge at the front. Stay with it.", "Here comes another one. Stay with it.", "They're pushing again. Hold on."],
  hold: ["Hold the wheel.", "Stay with it.", "Hold on."],
  bunchAttack: ["Attack! Go with it.", "They're going. Get on that wheel.", "Another attack. Close it now."],
  sprint: ["Sprint! Everything now.", "Out of the saddle. Sprint!"],
  groupColour: ["Everyone is looking at each other now.", "Nobody wants to pull. Be ready.", "Stay awake. It can go any moment."],
  resultSolo: ["You win! All alone. What a ride!"],
  resultWin: ["Yes! You win the sprint! What a ride!"],
  resultPodium: ["Second! So close. What a ride.", "Third! You're on the podium. Well done."],
};

/** Every message the race can say, for the recordings */
export function allRaceMessages(): string[] {
  return [
    ...Object.values(LINES).flat(),
    ...[withGap.up, withGap.down, withGap.hold].flatMap((say) => GAPS.map(([, g]) => say(g))),
    ...GAPS.filter(([s]) => s <= MAX_LEAD_S).map(([, g]) => withGap.lead(g)),
    ...Object.values(withRival).flatMap((say) => RIVALS.map(say)),
    ...BREAK_SIZES.map((n) => withNumber.clear(NUMBERS[n]!)),
    ...GROUP_SIZES.map((n) => withNumber.left(NUMBERS[n]!)),
  ];
}

export function gapWords(seconds: number): string {
  return GAPS.reduce((a, b) => (Math.abs(b[0] - seconds) < Math.abs(a[0] - seconds) ? b : a))[1];
}

/** Small seeded generator (mulberry32), so a reload tells the same story */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stretches above threshold. Short dips do not split them. */
export function findEfforts(samples: CourseSample[], cp: number): Effort[] {
  const efforts: Effort[] = [];
  samples.forEach(({ targetW }, s) => {
    if (targetW < cp * 1.02) return;
    const last = efforts.at(-1);
    if (last && s - last.endS < 20) last.endS = s + 1;
    else efforts.push({ startS: s, endS: s + 1, cost: 0 });
    efforts.at(-1)!.cost += targetW - cp;
  });
  return efforts.filter((e) => e.endS - e.startS >= 15);
}

/** Straight lines between points [second, value] */
function between(points: Array<[number, number]>, s: number): { value: number; growing: boolean } {
  const i = Math.max(1, points.findIndex(([at]) => at > s));
  const [t0, v0] = points[i - 1]!;
  const [t1, v1] = points[i] ?? points[i - 1]!;
  const part = t1 > t0 ? Math.min(1, Math.max(0, (s - t0) / (t1 - t0))) : 0;
  return { value: v0 + (v1 - v0) * part, growing: v1 > v0 };
}

const hardest = (efforts: Effort[]) => efforts.reduce<Effort | undefined>((a, b) => (a && a.cost >= b.cost ? a : b), undefined);

export function planRace(
  samples: CourseSample[],
  features: CourseFeature[],
  cp: number,
  seed: number,
  spokenName: (name: string) => string,
): RaceStory | undefined {
  const total = samples.length;
  const random = seeded(seed);
  const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)]!;
  const shuffle = <T>(list: T[]): T[] =>
    list.map((x) => [random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

  const efforts = findEfforts(samples, cp);
  const catchable = efforts.filter((e) => e.startS > total * 0.4 && e.endS < total * 0.75);
  // One of the two hardest, so that the race does not always turn on the same climb
  const caughtIn = pick(catchable.sort((a, b) => b.cost - a.cost).slice(0, 2));
  if (!caughtIn) return undefined;
  const later = efforts.filter((e) => e.startS > caughtIn.endS + 150 && e.endS < total - 60);
  const decisive = hardest(later);

  const possible: RaceEnding[] = ["sprint"];
  if (decisive) possible.push("chase", "survivor");
  if (decisive && total - decisive.endS > 120) possible.push("solo", "solo");
  const ending = pick(possible);

  // The break
  const goS = Math.round(total * (0.05 + random() * 0.05));
  const breakSize = pick(BREAK_SIZES);
  const peakS = Math.round(goS + (caughtIn.startS - goS) * (0.45 + random() * 0.2));
  const peakGap = Math.min(240, Math.max(60, (total / 60) * (1.4 + random() * 1.2)));
  const breakGap: Array<[number, number]> = [[goS, 5], [peakS, peakGap], [caughtIn.startS, 20], [caughtIn.endS, 0]];

  // What follows
  const middle = decisive ? Math.round((caughtIn.endS + decisive.startS) / 2) : total;
  const slipS = Math.round(caughtIn.endS + 60 + (middle - caughtIn.endS - 60) * random() * 0.6);
  const aheadGap: Array<[number, number]> = !decisive
    ? [[0, 0]]
    : ending === "survivor"
      ? [[caughtIn.endS, 15], [middle, 40], [decisive.startS, 15], [decisive.endS, 0]]
      : [[slipS, 8], [Math.max(middle, slipS + 1), 35], [decisive.startS, 15], [decisive.endS, 0]];
  const leadGap: Array<[number, number]> = decisive
    ? [[decisive.endS, 8], [Math.round(decisive.endS + (total - decisive.endS) * 0.5), MAX_LEAD_S], [total, 15]]
    : [[0, 0]];

  const stateAt = (s: number): RaceState => {
    const state = (phase: RacePhase, points?: Array<[number, number]>): RaceState => {
      const { value, growing } = points ? between(points, s) : { value: 0, growing: false };
      return { phase, gapS: value, growing };
    };
    if (s < goS) return state("bunch");
    if (s < caughtIn.endS) return state("break", breakGap);
    if (decisive && s < decisive.endS) {
      if (ending === "survivor") return state("survivor", aheadGap);
      if (ending === "chase" && s >= slipS) return state("behind", aheadGap);
      return state("group");
    }
    return ending === "solo" && decisive ? state("away", leadGap) : state("group");
  };

  // The rivals in the front group. One is dropped, and one may puncture.
  const [main, second, third] = shuffle(RIVALS) as [string, string, string];
  const groupEfforts = efforts.filter((e) => e.startS > caughtIn.endS && e !== decisive);
  const dropS = groupEfforts[0]?.endS ?? decisive?.endS ?? total;
  const flatS = Math.round(caughtIn.endS + (total - caughtIn.endS) * (0.3 + random() * 0.3));
  /** Rivals still with you. In a chase, the main one is up the road. */
  const present = (s: number): string[] => {
    const upTheRoad = stateAt(s).phase === "behind";
    return [...(upTheRoad ? [] : [main]), ...(s < dropS ? [second] : []), ...(s < flatS ? [third] : [])];
  };
  const sizeAt = (s: number): number => {
    const over = efforts.filter((e) => e.startS > caughtIn.endS && e.endS <= s).length;
    // At the end you, the main rival, and at most one more
    return GROUP_SIZES[Math.min(GROUP_SIZES.length - 1, over + (decisive && s >= decisive.endS ? 3 : 0))]!;
  };

  // Every list is used up before a message returns
  const decks = new Map<string, string[]>();
  const draw = (key: keyof typeof LINES): string => {
    let deck = decks.get(key);
    if (!deck?.length) decks.set(key, (deck = shuffle(LINES[key])));
    return deck.pop()!;
  };

  const nameOf = (e: Effort): string => {
    const f = features.find((x) => x.kind !== "finish" && x.startS <= e.startS + 5 && x.endS > e.startS + 5);
    return f ? spokenName(f.name) : draw("nextHard");
  };

  let moods: Array<"strong" | "tired" | "hiding"> = [];
  const rivalLine = (s: number): string => {
    const rival = pick(present(s));
    if (!rival) return draw("groupColour");
    if (moods.length === 0) moods = shuffle(["strong", "tired", "hiding"]);
    const kind = moods.pop()!;
    return `${withRival[kind](rival)} ${kind === "tired" ? draw("tiredTail") : draw("watch")}`;
  };

  let told = 0;
  let sizeTold = 0;
  const filler = (s: number): string => {
    const { phase, gapS, growing } = stateAt(s);
    const gap = gapWords(gapS);
    // Alternate the numbers with some colour
    const numbers = told++ % 2 === 0;
    switch (phase) {
      case "bunch":
        return draw("early");
      case "break":
        if (!numbers) return draw("breakColour");
        return growing ? `${withGap.up(gap)} ${draw("up")}` : `${withGap.down(gap)} ${draw("down")}`;
      case "survivor":
        return numbers ? `${withGap.hold(gap)} ${draw("behind")}` : rivalLine(s);
      case "behind":
        return numbers ? `${withGap.hold(gap)} ${draw("behind")}` : rivalLine(s);
      case "away":
        return `${withGap.lead(gap)} ${draw("lead")}`;
      case "group":
        if (total - s < 240 && present(s).includes(main)) return `${withRival.sprinter(main)} ${draw("watch")}`;
        if (numbers && sizeAt(s) !== sizeTold) {
          sizeTold = sizeAt(s);
          return `${withNumber.left(NUMBERS[sizeTold]!)} ${draw("groupColour")}`;
        }
        return rivalLine(s);
    }
  };

  const action = (s: number, category: string): string => {
    const { phase } = stateAt(s);
    if (category === "sprint") return draw("sprint");
    if (phase === "away") return draw("push");
    const attack = category === "attack";
    if (phase === "bunch" || phase === "break") return draw(attack ? "bunchAttack" : "surge");
    const rival = pick(present(s));
    if (!attack) return rival && random() < 0.6 ? `${withRival.pace(rival)} ${draw("hold")}` : draw("surge");
    return rival ? `${withRival.attack(rival)} ${draw("follow")}` : draw("surge");
  };

  const slots: RaceLineSlot[] = [];
  const at = (atS: number, wait: number, order: number, say: (s: number) => string) =>
    slots.push({ atS: Math.round(atS), latestS: Math.round(atS + wait), order, say });

  at(goS, 90, 1, () => `${withNumber.clear(NUMBERS[breakSize]!)} ${draw("letGo")}`);
  at(peakS, 90, 2, (s) => `${withGap.hold(gapWords(stateAt(s).gapS))} ${draw("up")}`);
  // Keep the break alive between the notes about the course
  for (let s = goS + NEWS_S; s < caughtIn.startS - 200; s += NEWS_S) {
    if (Math.abs(s - peakS) > 120) at(s, 110, 2, (t) => filler(t));
  }
  const plan = (e: Effort, key: "planCatch" | "planAttack" | "planClose" | "planFollow") =>
    at(e.startS - 150, 95, 1, () => `${draw("listen")} ${nameOf(e)} ${draw(key)}`);
  plan(caughtIn, "planCatch");
  at(caughtIn.startS + 1, 12, 0, () => draw("catchNow"));
  at(caughtIn.endS + 5, 50, 0, () => draw(ending === "survivor" ? "caughtButOne" : "caught"));

  for (const e of groupEfforts) {
    at(e.startS + 1, 8, 1, (s) => action(s, "attack"));
    if (e.endS === dropS && dropS < total - 60) at(e.endS + 5, 45, 1, () => `${withRival.dropped(second)} ${draw("held")}`);
    else at(e.endS + 5, 45, 2, (s) => (stateAt(s).phase === "away" ? draw("lead") : draw("held")));
  }
  if (flatS > dropS + 60 && flatS < total - 180) at(flatS, 60, 2, () => `${withRival.flat(third)} ${draw("noWait")}`);

  if (decisive) {
    if (ending === "chase") at(slipS, 60, 0, (s) => `${withRival.away(main)} ${withGap.hold(gapWords(stateAt(s).gapS))}`);
    plan(decisive, ending === "solo" ? "planAttack" : ending === "sprint" ? "planFollow" : "planClose");
    at(decisive.startS + 1, 12, 0, () =>
      ending === "solo" ? draw("attackNow") : ending === "sprint" ? `${withRival.attack(main)} ${draw("follow")}` : draw("closeNow"),
    );
    at(decisive.endS + 5, 50, 0, () =>
      ending === "solo" ? draw("clear") : ending === "chase" ? draw("across") : ending === "survivor" ? draw("lastCaught") : draw("held"),
    );
  }

  return {
    ending,
    goS,
    catch: caughtIn,
    decisive,
    stateAt,
    slots,
    filler,
    action,
    result: ending === "solo" ? draw("resultSolo") : draw(random() < 0.6 ? "resultWin" : "resultPodium"),
  };
}
