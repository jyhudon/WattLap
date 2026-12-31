import type { CourseFeature, CourseModel, CourseSample, StoryBeat } from "@wattlap/course-model";

export interface Position {
  sample: CourseSample;
  sectorName: string;
  sectorNumber: number;
  /** The feature being ridden now */
  feature?: CourseFeature;
  next?: CourseFeature;
  /** Latest thing said */
  beat?: StoryBeat;
}

export function positionAt(model: CourseModel, second: number): Position {
  const s = Math.min(model.totalSeconds - 1, Math.max(0, Math.floor(second)));
  const sectorIdx = Math.max(0, model.sectors.findIndex((x) => s >= x.startS && s < x.endS));
  return {
    sample: model.samples[s]!,
    sectorName: model.sectors[sectorIdx]?.name ?? "",
    sectorNumber: sectorIdx + 1,
    feature: model.features.find((f) => s >= f.startS && s < f.endS),
    next: model.features.find((f) => f.startS > s),
    beat: model.story.filter((b) => b.atS <= s).at(-1),
  };
}

/** Planned reserve, 0-100: the same measure as the Race Story battery */
export function reservePct(sample: CourseSample, athlete: { PP: number; CP: number }): number {
  const pct = ((sample.mpaW - athlete.CP) / (athlete.PP - athlete.CP)) * 100;
  return Math.round(Math.min(100, Math.max(0, pct)));
}
