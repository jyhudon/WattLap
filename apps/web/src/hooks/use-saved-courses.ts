"use client";

import { useSyncExternalStore } from "react";
import { getSavedCourses, subscribeToSavedCourses, type SavedCourse } from "@/lib/saved-courses";

const NONE: SavedCourse[] = [];

/** Courses the rider added, kept up to date when one is saved or deleted. */
export function useSavedCourses(): SavedCourse[] {
  return useSyncExternalStore(subscribeToSavedCourses, getSavedCourses, () => NONE);
}
