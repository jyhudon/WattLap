/**
 * Race story: what is said, and when. See specs/COURSE_VIEW_SPEC.md section 7.
 */
import type { RawRaceBlueprint } from "@wattlap/core";
import type { RaceStory } from "./race-story.js";
import { SHOUT_BEFORE_END_S, type HardEffort } from "./hard-efforts.js";
import { NOTE_VARIANTS } from "./note-variants.js";
import type { ResolvedCourse } from "./resolve-features.js";
import type { StoryBeat } from "./types.js";

export const MIN_BEAT_GAP_S = 20;
const MAX_DELAY_S = 20;
const AHEAD_S = 30;
const RADIO_DELAY_S = 5;
const HISTORY_MIN_LINK_S = 90;
const FINISH_S = 30;

/** Who goes first when two beats want the same moment */
const ORDER = { finish: 0, feature_ahead: 1, race: [2, 4, 6], action: 3, team_radio: 2.5, history: 5 };
/** No silence is longer than this while a race is on */
export const MAX_SILENCE_S = 180;
const SHOUT_S = 6;
/** A race message is worded after it is placed, so this is a typical length */
const RACE_TALK_S = 6;
/** Room a message needs, so that a long one is never cut off on the radio */
const airTime = ({ text }: StoryBeat) => Math.max(MIN_BEAT_GAP_S, Math.ceil(4 + text.length / 13));
const RACE_CATEGORIES = new Set(["attack", "surge", "bridge", "chase", "sprint"]);

interface Candidate extends StoryBeat {
  order: number;
  latestS: number;
  say: (atS: number) => string;
}

/** Quotes a fixed power, which may not match the rider's level */
const FIXED_POWER = /\d[\d,.]*\s*(W\b|watts?)|\d+%\+|\bFTP\b/i;
/** Quotes a real distance or time, which is false on a condensed course */
const REAL_DISTANCE =
  /\b(\d+|two|three|four|five|six|seven|eight|nine|ten|eleven(-point-nine)?)[\s-]*(km|kilomet\w+|minutes?|met(er|re)s?|m\b|seconds?)|\bkm\s*\d/i;

const GENERIC_NAME_WORDS = new Set([
  "passage", "final", "finish", "finishing", "straight", "monte", "colle", "strada", "sector",
  "oude", "nieuwe", "berg", "saint", "climb", "street",
]);

export function splitSentences(text: string): string[] {
  return (text.match(/(?:[^.!?]|[.](?=\d))+[.!?]*/g) ?? []).map((s) => s.trim()).filter(Boolean);
}

const normalize = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function nameWords(name: string): string[] {
  return normalize(name)
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 5 && !GENERIC_NAME_WORDS.has(w));
}

/** Words that identify features that are not ridden, and no ridden one */
function unriddenWords(course: ResolvedCourse): Set<string> {
  const ridden = new Set(course.features.flatMap((f) => nameWords(f.name)));
  return new Set(course.unriddenNames.flatMap(nameWords).filter((w) => !ridden.has(w)));
}

/** Keeps the sentences that are true for this ride. */
export function fitToRide(text: string, unridden: Set<string>, isOrder = true): string {
  return splitSentences(text)
    .filter((s) => !(isOrder && (FIXED_POWER.test(s) || REAL_DISTANCE.test(s))))
    .filter((s) => !normalize(s).split(/[^a-z]+/).some((w) => unridden.has(w)))
    .join(" ");
}

/** Said when the race file has nothing that fits */
export const DEFAULT_LINES = { feature: "Coming up.", finish: "The line." };

/** Other ways to say a text, by the text itself. A course file brings its own in radio.other_ways. */
export type OtherWays = Record<string, string[]>;

export const otherWaysOf = (blueprint: RawRaceBlueprint | undefined): OtherWays | undefined =>
  (blueprint as { radio?: { other_ways?: OtherWays } } | undefined)?.radio?.other_ways;

export const noteWays = (name: string, note: string, otherWays?: OtherWays): string[] => [
  note,
  ...(NOTE_VARIANTS[name] ?? []),
  ...(otherWays?.[note] ?? []),
];

/**
 * One way to say a note: the race file's own words, or another version.
 * It depends on the seed alone, so the race itself stays the same.
 */
export function wordNote(name: string, note: string, seed: number, otherWays?: OtherWays): string {
  const ways = noteWays(name, note, otherWays);
  let mix = seed >>> 0;
  for (const c of name) mix = Math.imul(mix ^ c.charCodeAt(0), 0x01000193) >>> 0;
  mix = (mix ^ (mix >>> 15)) >>> 0;
  return ways[mix % ways.length]!;
}

export function buildStory(
  course: ResolvedCourse,
  blueprint: RawRaceBlueprint | undefined,
  totalSeconds: number,
  race?: RaceStory,
  storySeed = 1,
  efforts: HardEffort[] = [],
): StoryBeat[] {
  const unridden = unriddenWords(course);
  const fit = (name: string, note: string) =>
    fitToRide(wordNote(name, note, storySeed, otherWaysOf(blueprint)), unridden) || fitToRide(note, unridden);
  const candidates: Candidate[] = [];
  const add = (order: number, beat: StoryBeat, latestS = beat.atS + MAX_DELAY_S) => {
    if (beat.text) candidates.push({ ...beat, order, latestS, say: () => beat.text });
  };

  for (const sector of course.sectors) {
    const message = blueprint?.sectors.find((s) => s.id === sector.id)?.ds_message;
    if (message) {
      add(ORDER.team_radio, { atS: sector.startS + RADIO_DELAY_S, kind: "team_radio", title: "Team radio", text: fit(sector.name, message) });
    }
  }

  let previousEnd = 0;
  let finishNote = "";
  let finishId: string | undefined;
  for (const f of course.features) {
    if (f.kind === "finish") {
      finishNote = fit(f.name, f.note ?? "");
      finishId = f.id;
    } else {
      const text = fit(f.name, f.note ?? "") || DEFAULT_LINES.feature;
      add(
        ORDER.feature_ahead,
        { atS: Math.max(previousEnd, f.startS - AHEAD_S), kind: "feature_ahead", title: f.name, text, featureId: f.id },
        Math.min(f.startS, f.startS - AHEAD_S + MAX_DELAY_S),
      );
      if (f.history && f.startS - previousEnd > HISTORY_MIN_LINK_S) {
        add(ORDER.history, {
          atS: Math.round((previousEnd + f.startS) / 2),
          kind: "history",
          title: f.name,
          // Facts about past races may quote watts and kilometres
          text: fitToRide(f.history, unridden, false),
          featureId: f.id,
        });
      }
    }
    previousEnd = f.endS;
  }

  if (race) {
    const beat = { kind: "race" as const, title: "Race situation", text: "" };
    for (const slot of race.slots) candidates.push({ ...beat, ...slot, order: ORDER.race[slot.order]! });
    for (const { atS, event } of course.actions) {
      if (!RACE_CATEGORIES.has(event.category)) continue;
      candidates.push({ ...beat, atS, latestS: atS + 5, order: ORDER.action, say: (s) => race.action(s, event.category) });
    }
  }

  add(ORDER.finish, { atS: Math.max(0, totalSeconds - FINISH_S), kind: "finish", title: "Finish", text: finishNote || DEFAULT_LINES.finish, featureId: finishId });
  if (race) add(ORDER.finish, { atS: totalSeconds - 1, kind: "finish", title: "Result", text: race.result });

  /** A message that would still be talking when a shout comes waits until after it */
  const afterShout = (at: number, { text }: StoryBeat): number => {
    const talkS = text ? 2 + text.length / 13 : RACE_TALK_S;
    const e = efforts.find(({ endS }) => at < endS - SHOUT_BEFORE_END_S + SHOUT_S && at + talkS > endS - SHOUT_BEFORE_END_S);
    return e ? e.endS - SHOUT_BEFORE_END_S + SHOUT_S : at;
  };

  // Place by order. A losing beat moves a little later, or is dropped.
  candidates.sort((a, b) => a.order - b.order || a.atS - b.atS);
  const placed: Candidate[] = [];
  for (const beat of candidates) {
    let at = beat.atS;
    for (;;) {
      const clash = placed.find((p) => (p.atS <= at ? at - p.atS < airTime(p) : p.atS - at < airTime(beat)));
      const next = clash ? clash.atS + airTime(clash) : afterShout(at, beat);
      // A message that can't wait is said anyway, and the shout cuts it off
      if (next === at || (!clash && next > beat.latestS)) break;
      at = next;
    }
    if (at === beat.atS || (at <= beat.latestS && at < totalSeconds)) placed.push({ ...beat, atS: at });
  }
  placed.sort((a, b) => a.atS - b.atS);

  // Fill the long silences with the state of the race
  const story: Candidate[] = [];
  let last = 0;
  for (const beat of placed) {
    const parts = race ? Math.ceil((beat.atS - last) / MAX_SILENCE_S) : 1;
    for (let i = 1; i < parts; i++) {
      const wanted = Math.round(last + ((beat.atS - last) * i) / parts);
      const later = afterShout(wanted, { atS: wanted, kind: "race", title: "", text: "" });
      const atS = beat.atS - later >= MIN_BEAT_GAP_S ? later : wanted;
      story.push({ atS, latestS: atS, order: 0, kind: "race", title: "Race situation", text: "", say: race!.filler });
    }
    story.push(beat);
    last = beat.atS;
  }
  // Worded in riding order, so that messages do not repeat until they must
  return story.map(({ atS, kind, title, featureId, say }) => ({ atS, kind, title, text: say(atS), ...(featureId && { featureId }) }));
}
