/**
 * Adds the race story to a finished ZWO file as timed on-screen messages.
 * The workout steps themselves are not changed.
 */
import type { StoryBeat } from "./types.js";

export const MAX_MESSAGE_CHARS = 80;
const MAX_PARTS = 3;
const PART_SECONDS = 6;

/** Splits at words into parts of at most 80 characters. */
export function splitMessage(text: string): string[] {
  const parts: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > MAX_MESSAGE_CHARS) {
      parts.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) parts.push(line);
  return parts;
}

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function addMessagesToZwo(zwo: string, story: StoryBeat[]): string {
  const totalS = [...zwo.matchAll(/<SteadyState Duration="(\d+)"/g)].reduce((sum, m) => sum + Number(m[1]), 0);
  // The result comes on the line, too late to read in the training app
  const messages = story.filter((beat) => beat.atS + PART_SECONDS <= totalS).flatMap((beat) => {
    // Whole sentences only: stop before the first one that does not fit
    const parts: string[] = [];
    for (const sentence of `${beat.title}: ${beat.text}`.match(/[^.!?]+[.!?]*/g) ?? []) {
      const next = splitMessage([...parts, sentence.trim()].join(" "));
      if (next.length > MAX_PARTS && parts.length > 0) break;
      parts.splice(0, parts.length, ...next.slice(0, MAX_PARTS));
    }
    return parts.map((text, i) => ({ atS: beat.atS + i * PART_SECONDS, text }));
  });

  let stepStart = 0;
  let next = 0;
  return zwo.replace(/^([ \t]*)<SteadyState Duration="(\d+)"([^>]*?)\/>/gm, (step, indent: string, duration: string, rest: string) => {
    const stepEnd = stepStart + Number(duration);
    const inside: string[] = [];
    while (next < messages.length && messages[next]!.atS < stepEnd) {
      const m = messages[next++]!;
      inside.push(
        `${indent}    <textevent timeoffset="${Math.max(0, m.atS - stepStart)}" message="${escapeXml(m.text)}" duration="${PART_SECONDS}"/>`,
      );
    }
    stepStart = stepEnd;
    if (inside.length === 0) return step;
    return `${indent}<SteadyState Duration="${duration}"${rest}>\n${inside.join("\n")}\n${indent}</SteadyState>`;
  });
}
