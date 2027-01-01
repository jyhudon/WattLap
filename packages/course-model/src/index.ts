/**
 * @wattlap/course-model
 *
 * Reads a finished workout and rebuilds the condensed course and race story.
 * Never modifies its input. See specs/COURSE_VIEW_SPEC.md.
 */
import { buildSamples } from "./build-course.js";
import { buildStory } from "./build-story.js";
import { hardEfforts } from "./hard-efforts.js";
import { planRace } from "./race-story.js";
import { spokenName } from "./radio-lines.js";
import { resolveFeatures } from "./resolve-features.js";
import type { CourseModel, CourseModelInput } from "./types.js";

export const DEFAULT_SYSTEM_WEIGHT_KG = 83;

export function buildCourseModel(input: CourseModelInput): CourseModel {
  const { athlete, blueprint } = input;
  const course = resolveFeatures(input);
  const realRaceKm = blueprint?.total_distance_km ?? 0;
  const samples = buildSamples(
    course.power,
    course.features,
    athlete,
    realRaceKm,
    input.systemWeightKg ?? DEFAULT_SYSTEM_WEIGHT_KG,
  );
  const race = planRace(samples, course.features, athlete.CP, input.storySeed ?? 1, spokenName);
  return {
    raceName: blueprint?.race_name ?? input.raceName ?? "Race",
    totalSeconds: samples.length,
    totalKm: samples.at(-1)?.km ?? 0,
    realRaceKm,
    sectors: course.sectors,
    samples,
    features: course.features,
    story: buildStory(course, blueprint, samples.length, race, input.storySeed, hardEfforts(samples, athlete.CP)),
  };
}

export { CompanionClock } from "./companion-clock.js";
export type { ClockSnapshot } from "./companion-clock.js";
export { addMessagesToZwo } from "./zwo-messages.js";
export { allRadioLines, radioLines, RADIO_CHECK } from "./radio-lines.js";
export type { RadioLine, RadioVoice } from "./radio-lines.js";
export { hardEfforts, SHOUT_BEFORE_END_S } from "./hard-efforts.js";
export type { HardEffort } from "./hard-efforts.js";
export { ShoutDeck, SHOUTS } from "./shouts.js";
export type * from "./types.js";
export { buildStory, splitSentences } from "./build-story.js";
export { gapWords, LINES as RACE_LINES, planRace, RIVALS, seeded } from "./race-story.js";
export { spokenName } from "./radio-lines.js";
