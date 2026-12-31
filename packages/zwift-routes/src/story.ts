/**
 * An invented race on the route. The race itself is WattLap's own race story,
 * unchanged: it reads the planned efforts and tells a race that fits them.
 * The course file can add its own lines. Every message is tied to a place.
 */
import { buildStory, planRace, spokenName, type CourseFeature, type CourseSample, type StoryBeat } from "@wattlap/course-model";
import { RACE_EVENT_LIBRARY, type FitnessSignature } from "@wattlap/core";
import { features, secondAt, type RideLog, type Road } from "./road.js";
import type { RouteBeat, RouteCourse, RouteStep } from "./types.js";

export interface RoadAction {
  eventId: string;
  metres: number;
}

interface StoryInput {
  course: RouteCourse;
  road: Road;
  steps: RouteStep[];
  samples: CourseSample[];
  log: RideLog;
  athlete: FitnessSignature;
  seed: number;
  actions: RoadAction[];
}

/** Seconds a message needs on the radio */
const airTime = (text: string) => Math.max(20, Math.ceil(4 + text.length / 13));
const TURN_S = 90;
const DEFAULT_BEFORE_KM = 0.5;

export function tellStory({ course, road, steps, samples, log, athlete, seed, actions }: StoryInput): RouteBeat[] {
  const total = samples.length;
  const second = (km: number) => Math.min(total - 1, secondAt(log, km * 1000));
  const climbs: CourseFeature[] = steps
    .filter((s) => s.kind === "climb")
    .map((s, i) => ({
      id: `climb_${i}`,
      name: s.label,
      kind: "climb" as const,
      startS: second(s.fromKm),
      endS: second(s.toKm),
      surface: "tarmac" as const,
      avgGradientPct: s.gradePct ?? 0,
      realKmStart: s.fromKm,
      realLengthKm: s.toKm - s.fromKm,
    }));
  const raceActions = actions.flatMap(({ eventId, metres }) => {
    const id = eventId.replace(/^injected_\d+_/, "").replace(eventId.startsWith("injected_") ? /_\d+$/ : /$^/, "");
    const event = RACE_EVENT_LIBRARY.find((e) => e.id === id);
    return event ? [{ atS: secondAt(log, metres), event }] : [];
  });
  // The race turns on hard efforts. On an easy ride the hardest ones count, even below threshold.
  let race: ReturnType<typeof planRace>;
  for (let part = 1; !race && part > 0.7; part -= 0.04) race = planRace(samples, climbs, athlete.CP * part, seed, spokenName);
  if (!race) {
    // One long climb: the race turns somewhere on it, which the engine's steady target does not show
    const from = [0.6, 0.5, 0.68].map((part) => Math.round(total * part)).find((s) => climbs.some((c) => c.startS <= s && c.endS >= s + TURN_S));
    if (from !== undefined) {
      const marked = samples.map((s, t) => ({ ...s, targetW: t >= from && t < from + TURN_S ? athlete.CP * 1.2 : Math.min(s.targetW, athlete.CP) }));
      race = planRace(marked, climbs, athlete.CP, seed, spokenName);
    }
  }
  const invented = buildStory(
    { power: log.watts, sectors: [{ id: 1, name: course.name, startS: 0, endS: total }], features: climbs, actions: raceActions, unriddenNames: [] },
    undefined,
    total,
    race,
  );

  // The course's own lines come first. The race makes room for them.
  const own = ownLines(course, road, second);
  for (const s of steps) {
    if (s.kind === "sprint") own.push({ atS: Math.max(0, second(s.fromKm) - 25), kind: "feature_ahead", title: s.label, text: "Coming up." });
  }
  const story: StoryBeat[] = [];
  for (const beat of [...own, ...invented.filter((b) => b.kind === "finish"), ...invented.filter((b) => b.kind !== "finish")]) {
    if (story.every((b) => (b.atS <= beat.atS ? beat.atS - b.atS >= airTime(b.text) : b.atS - beat.atS >= airTime(beat.text)))) story.push(beat);
  }
  return story.sort((a, b) => a.atS - b.atS).map((b) => ({ ...b, km: b.atS === 0 ? 0 : samples[Math.min(total, b.atS) - 1]!.km }));
}

function ownLines(course: RouteCourse, road: Road, second: (km: number) => number): StoryBeat[] {
  const beats: StoryBeat[] = [];
  if (course.story?.premise) beats.push({ atS: 5, kind: "team_radio", title: "Team radio", text: course.story.premise });
  const placed = features(course, road);
  for (const line of course.story?.lines ?? []) {
    const laps = line.lap === "every" ? Array.from({ length: road.laps }, (_, i) => i) : [line.lap === "last" ? road.laps - 1 : 0];
    for (const lap of laps) {
      const feature = placed.find((f) => f.id === line.feature_id && f.lap === lap);
      const km = feature ? feature.fromM / 1000 - (line.before_km ?? DEFAULT_BEFORE_KM) : line.at_km !== undefined ? line.at_km + (lap * road.lapM) / 1000 : undefined;
      if (km === undefined) continue;
      beats.push({ atS: Math.max(1, second(Math.max(0, km))), kind: "race", title: feature?.name ?? "Race situation", text: line.text });
    }
  }
  return beats.sort((a, b) => a.atS - b.atS);
}
