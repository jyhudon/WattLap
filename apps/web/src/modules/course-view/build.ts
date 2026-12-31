import { addMessagesToZwo, buildCourseModel, type CourseModel } from "@wattlap/course-model";
import { generateZWO } from "@/lib/export-zwo";
import type { CourseWorkout } from "./types";

export function modelFor(workout: CourseWorkout): CourseModel {
  return buildCourseModel(workout);
}

/** Downloads the usual ZWO file with the race notes added as timed messages. */
export function downloadZWOWithNotes(workout: CourseWorkout): void {
  const zwo = addMessagesToZwo(
    generateZWO(workout.timeline, workout.athlete.CP),
    modelFor(workout).story,
  );
  const url = URL.createObjectURL(new Blob([zwo], { type: "application/xml" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "wattlap-workout.zwo";
  a.click();
  URL.revokeObjectURL(url);
}
