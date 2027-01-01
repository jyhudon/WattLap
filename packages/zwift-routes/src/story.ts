/** The course file's own lines, tied to their place on the road. They are about the road, not about who is ahead. */
import { seeded, type CourseSample } from "@wattlap/course-model";
import { features, secondAt, type RideLog, type Road } from "./road.js";
import type { RouteBeat, RouteCourse } from "./types.js";

const DEFAULT_BEFORE_KM = 0.5;

export function ownLines(course: RouteCourse, road: Road, samples: CourseSample[], log: RideLog, seed: number): RouteBeat[] {
  const random = seeded(seed ^ 0x3a7);
  const word = (text: string) => {
    const ways = [text, ...(course.radio?.other_ways?.[text] ?? [])];
    return ways[Math.floor(random() * ways.length)]!;
  };
  const beats: RouteBeat[] = [];
  const add = (km: number, title: string, text: string) => {
    const atS = Math.min(samples.length - 1, secondAt(log, Math.max(0, km) * 1000));
    beats.push({ atS, km: Math.max(0, km), kind: "race", title, text: word(text) });
  };
  if (course.story?.premise) add(0.05, "Team car", course.story.premise);
  const placed = features(course, road);
  for (const line of course.story?.lines ?? []) {
    const laps = line.lap === "every" ? Array.from({ length: road.laps }, (_, i) => i) : [line.lap === "last" ? road.laps - 1 : 0];
    for (const lap of laps) {
      const feature = placed.find((f) => f.id === line.feature_id && f.lap === lap);
      if (feature) add(feature.fromM / 1000 - (line.before_km ?? DEFAULT_BEFORE_KM), feature.name, line.text);
      else if (line.at_km !== undefined) add(line.at_km + (lap * road.lapM) / 1000, "The road", line.text);
    }
  }
  return beats.sort((a, b) => a.km - b.km);
}
