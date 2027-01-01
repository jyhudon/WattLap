/**
 * What the spoken radio says for a story beat, one recorded clip per line.
 * The clips are made from allRadioLines() by tools/radio-voice.
 */
import type { RawRaceBlueprint } from "@wattlap/core";
import { DEFAULT_LINES, fitToRide, noteWays, otherWaysOf, splitSentences } from "./build-story.js";
import { allRaceMessages } from "./race-story.js";
import { SHOUTS } from "./shouts.js";
import type { StoryBeat } from "./types.js";

/** The team director gives the orders. The commentator tells the race history. */
export type RadioVoice = "director" | "commentator";

export interface RadioLine {
  voice: RadioVoice;
  text: string;
}

export const RADIO_CHECK = "Radio check. I hear you loud and clear.";
const OPENERS = [
  "Okay guys, listen up.", "Okay guys.", "Guys, team car here.", "Hello, hello, you hear me?", "Right, listen.",
  "It's me again.", "Okay, a few words from the car.", "Guys, one thing.",
];

const ORDINALS: Record<string, string> = { "1st": "first", "2nd": "second", "3rd": "third" };

/** "Paterberg (2nd/final passage)" is said as "Paterberg, final passage." The lap number of a short lap is left out. */
export function spokenName(name: string): string {
  return (
    name
      .replace(/ — (Lap \d+|Last lap)$/, "")
      .replace(/\((?:\w+\/)?([^)]*)\)/g, ", $1")
      .replace(/\s*[—/]\s*/g, ", ")
      .replace(/\b(1st|2nd|3rd)\b/g, (n) => ORDINALS[n]!)
      .replace(/\s+,/g, ",")
      .trim() + "."
  );
}

export function radioLines(beat: StoryBeat): RadioLine[] {
  const voice: RadioVoice = beat.kind === "history" ? "commentator" : "director";
  const lines = splitSentences(beat.text);
  if (beat.kind === "team_radio") lines.unshift(OPENERS[beat.atS % OPENERS.length]!);
  if (beat.kind === "feature_ahead" || beat.kind === "history") lines.unshift(spokenName(beat.title));
  return lines.map((text) => ({ voice, text }));
}

/** Every line that a ride on this race can say */
export function allRadioLines(blueprint: RawRaceBlueprint): RadioLine[] {
  const director = [RADIO_CHECK, ...OPENERS, ...Object.values(DEFAULT_LINES), ...SHOUTS, ...allRaceMessages().flatMap(splitSentences)];
  const commentator: string[] = [];
  const none = new Set<string>();
  const other = otherWaysOf(blueprint);
  for (const text of (blueprint as { lap_messages?: string[] }).lap_messages ?? []) director.push(...noteWays("", text, other).flatMap(splitSentences));
  const ways = (name: string, note = "") =>
    noteWays(name, note, other).flatMap((way) => splitSentences(fitToRide(way, none)));
  for (const sector of blueprint.sectors) {
    director.push(...ways(sector.name, sector.ds_message));
    for (const f of sector.features ?? []) {
      if (f.feature_type === "neutral_start") continue;
      director.push(spokenName(f.name), ...[f.tactical_note, ...((f as { lap_notes?: string[] }).lap_notes ?? [])].flatMap((note) => ways(f.name, note)));
      if (f.historical_significance) {
        commentator.push(spokenName(f.name), ...splitSentences(fitToRide(f.historical_significance, none, false)));
      }
    }
  }
  return [
    ...[...new Set(director)].map((text) => ({ voice: "director" as const, text })),
    ...[...new Set(commentator)].map((text) => ({ voice: "commentator" as const, text })),
  ];
}
