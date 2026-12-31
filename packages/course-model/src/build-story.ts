/**
 * Race story: what is said, and when. See specs/COURSE_VIEW_SPEC.md section 7.
 */
import type { RawRaceBlueprint } from "@wattlap/core";
import type { RaceEventDef, ResolvedCourse } from "./resolve-features.js";
import type { StoryBeat, StoryKind } from "./types.js";

export const MIN_BEAT_GAP_S = 20;
const MAX_DELAY_S = 20;
const AHEAD_S = 30;
const RADIO_DELAY_S = 5;
const HISTORY_MIN_LINK_S = 90;
const FINISH_S = 30;

const PRIORITY: StoryKind[] = ["finish", "feature_ahead", "race_action", "team_radio", "history"];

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

export const ACTION_LINES: Partial<Record<RaceEventDef["category"], string[]>> = {
  attack: ["Attack! Go with it.", "They're going. Get on that wheel.", "Another attack. Close it now."],
  surge: ["The pace lifts. Hold the wheel.", "Surge at the front. Stay with it."],
  bridge: ["Gap in front. Bridge across now.", "Jump across before it closes."],
  chase: ["The chase is on. Take your turn.", "Keep the break in sight."],
  sprint: ["Sprint! Everything now.", "Out of the saddle. Sprint!"],
};

export function buildStory(
  course: ResolvedCourse,
  blueprint: RawRaceBlueprint | undefined,
  totalSeconds: number,
): StoryBeat[] {
  const unridden = unriddenWords(course);
  const candidates: Array<StoryBeat & { latestS: number }> = [];
  const add = (beat: StoryBeat, latestS = beat.atS + MAX_DELAY_S) => {
    if (beat.text) candidates.push({ ...beat, latestS });
  };

  for (const sector of course.sectors) {
    const message = blueprint?.sectors.find((s) => s.id === sector.id)?.ds_message;
    if (message) {
      add({ atS: sector.startS + RADIO_DELAY_S, kind: "team_radio", title: "Team radio", text: fitToRide(message, unridden) });
    }
  }

  let previousEnd = 0;
  let finishNote = "";
  let finishId: string | undefined;
  for (const f of course.features) {
    if (f.kind === "finish") {
      finishNote = fitToRide(f.note ?? "", unridden);
      finishId = f.id;
    } else {
      const text = fitToRide(f.note ?? "", unridden) || DEFAULT_LINES.feature;
      add(
        { atS: Math.max(previousEnd, f.startS - AHEAD_S), kind: "feature_ahead", title: f.name, text, featureId: f.id },
        Math.min(f.startS, f.startS - AHEAD_S + MAX_DELAY_S),
      );
      if (f.history && f.startS - previousEnd > HISTORY_MIN_LINK_S) {
        add({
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

  const used: Record<string, number> = {};
  for (const { atS, event } of course.actions) {
    const lines = ACTION_LINES[event.category];
    if (!lines) continue;
    const n = (used[event.category] = (used[event.category] ?? -1) + 1);
    add({ atS, kind: "race_action", title: event.name, text: lines[n % lines.length]! }, atS + 5);
  }

  add({ atS: Math.max(0, totalSeconds - FINISH_S), kind: "finish", title: "Finish", text: finishNote || DEFAULT_LINES.finish, featureId: finishId });

  // Place by priority. A losing beat moves a little later, or is dropped.
  candidates.sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind) || a.atS - b.atS);
  const placed: StoryBeat[] = [];
  for (const { latestS, ...beat } of candidates) {
    let at = beat.atS;
    for (;;) {
      const clash = placed.find((p) => Math.abs(p.atS - at) < MIN_BEAT_GAP_S);
      if (!clash) break;
      at = clash.atS + MIN_BEAT_GAP_S;
    }
    if (at === beat.atS || (at <= latestS && at < totalSeconds)) placed.push({ ...beat, atS: at });
  }
  return placed.sort((a, b) => a.atS - b.atS);
}
