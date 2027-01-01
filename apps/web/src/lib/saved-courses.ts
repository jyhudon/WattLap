/**
 * Courses the rider added. They live in this browser's storage only, until
 * the rider deletes them. Races are also put in the core registry, so the rest
 * of the app treats them like the built-in ones.
 */
import { getRaceEntry, loadAndRegisterBlueprint, unregisterRace } from "@wattlap/core";
import {
  parseCourse,
  type CourseFile,
  type RaceCourse,
  type ZwiftCourse,
} from "@wattlap/course-files";
import { deleteClips, saveClips } from "./course-clips";
import { forgetZwiftWorkout } from "@/modules/zwift-route/use-zwift-setup";

const KEY_PREFIX = "wattlap_course:";

export interface SavedCourse {
  /** Value in the course list. Races: the registry id. Zwift routes: "zwift:<id>". */
  id: string;
  file: CourseFile;
}

const NONE: SavedCourse[] = [];
let courses: SavedCourse[] | null = null;
const listeners = new Set<() => void>();

function publish(next: SavedCourse[]): void {
  courses = next.sort((a, b) => a.file.name.localeCompare(b.file.name));
  listeners.forEach((l) => l());
}

/** Registers a race under its own name. The registry gets its own copy. */
function registerRace(course: RaceCourse): string {
  const result = loadAndRegisterBlueprint(structuredClone(course));
  if (!result.ok) throw new Error(result.errors.join("\n"));
  return result.id;
}

function readStorage(): SavedCourse[] {
  const found: SavedCourse[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      if (!key.startsWith(KEY_PREFIX)) continue;
      try {
        const parsed = parseCourse(JSON.parse(localStorage.getItem(key)!));
        if (!parsed.ok) continue;
        const { file } = parsed;
        const id = file.type === "race" ? registerRace(file.course) : `zwift:${file.course.id}`;
        found.push({ id, file });
      } catch {
        // One unreadable course must not hide the others
      }
    }
  } catch {
    // Storage blocked: no saved courses
  }
  return found.sort((a, b) => a.file.name.localeCompare(b.file.name));
}

export function getSavedCourses(): SavedCourse[] {
  if (typeof window === "undefined") return NONE;
  return (courses ??= readStorage());
}

export function subscribeToSavedCourses(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSavedZwiftCourses(): ZwiftCourse[] {
  return getSavedCourses().flatMap((c) => (c.file.type === "zwift_route" ? [c.file.course] : []));
}

/** Must give the same id as the core registry does for a race name */
const slug = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * The file as it will be saved. A race that has the name of a built-in race is
 * renamed, so that it can never take the built-in race's place.
 */
export function prepareForSaving(file: CourseFile): { file: CourseFile; replaces: boolean } {
  let next = file;
  if (file.type === "race") {
    let { name } = file;
    if (getRaceEntry(slug(name))?.builtIn) name = `${name} (imported)`;
    next = { type: "race", name, course: { ...file.course, race_name: name } };
  }
  const id = idOf(next);
  return { file: next, replaces: getSavedCourses().some((c) => c.id === id) };
}

const idOf = (file: CourseFile): string =>
  file.type === "race" ? slug(file.name) : `zwift:${file.course.id}`;

/** The file without its radio recordings, which are stored on their own */
function withoutClips(file: CourseFile): CourseFile {
  const { clips: _, ...radio } = file.course.radio ?? {};
  return { ...file, course: { ...file.course, radio } } as CourseFile;
}

/** Saves a prepared course and returns its id. Throws a message for the rider. */
export function saveCourse(given: CourseFile): string {
  const clips = given.course.radio?.clips;
  const file = withoutClips(given);
  let id = idOf(file);
  if (file.type === "race") {
    if (getRaceEntry(id)?.builtIn) throw new Error("A built-in race already has this name.");
    id = registerRace(file.course);
  }
  const others = getSavedCourses().filter((c) => c.id !== id);
  try {
    localStorage.setItem(KEY_PREFIX + id, JSON.stringify(file.course));
  } catch {
    const previous = getSavedCourses().find((c) => c.id === id)?.file;
    if (previous?.type === "race") registerRace(previous.course);
    else unregisterRace(id);
    throw new Error("This browser has no room left for the course. Delete a saved course and try again.");
  }
  // Without its recordings a course still works, so a full disk is no reason to refuse it
  void (clips ? saveClips(id, clips) : deleteClips(id)).catch(() => {});
  publish([...others, { id, file }]);
  return id;
}

export function deleteCourse(id: string): void {
  const file = getSavedCourses().find((c) => c.id === id)?.file;
  if (!file) return;
  localStorage.removeItem(KEY_PREFIX + id);
  void deleteClips(id).catch(() => {});
  if (file.type === "race") unregisterRace(id);
  else forgetZwiftWorkout(file.course.id);
  publish(getSavedCourses().filter((c) => c.id !== id));
}
