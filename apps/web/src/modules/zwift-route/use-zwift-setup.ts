"use client";

import { useEffect, useState } from "react";
import type { FitnessSignature } from "@wattlap/core";
import type { ZwiftCourse } from "@wattlap/course-files";
import type { Level } from "@wattlap/zwift-routes";

export const MAX_LAPS = 10;
const DEFAULT_RIDER_KG = 75;
const WEIGHT_KEY = "wattlap-zwift-rider-kg";
const workoutKey = (courseId: string) => `wattlap-zwift-workout-${courseId}`;

/** Everything that decides a workout: the same request always gives the same one. */
export interface ZwiftWorkoutRequest {
  athlete: FitnessSignature;
  level: Level;
  laps: number;
  riderKg: number;
  seed: number;
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Without storage the choice lasts until the page is closed
  }
}

export function forgetZwiftWorkout(courseId: string): void {
  localStorage.removeItem(workoutKey(courseId));
  localStorage.removeItem(`wattlap-zwift-choice-${courseId}`); // left by the first version
}

export interface ZwiftSetup {
  isLap: boolean;
  laps: number;
  setLaps: (laps: number) => void;
  weight: string;
  setWeight: (weight: string) => void;
  weightOk: boolean;
  /** The last workout made for this route. Kept, so that a reload brings it back. */
  request: ZwiftWorkoutRequest | null;
  generate: (athlete: FitnessSignature, level: Level) => void;
}

/** Settings of the chosen Zwift route. Null while a race is chosen. */
export function useZwiftSetup(course: ZwiftCourse | null, riderWeightKg?: number): ZwiftSetup | null {
  const id = course?.id;
  const [loadedId, setLoadedId] = useState<string>();
  const [laps, setLaps] = useState(1);
  const [weight, setWeight] = useState("");
  const [request, setRequest] = useState<ZwiftWorkoutRequest | null>(null);

  useEffect(() => {
    if (!id) return;
    const last = read<ZwiftWorkoutRequest>(workoutKey(id));
    setRequest(last);
    setLaps(last?.laps ?? 1);
    setWeight(String(read<number>(WEIGHT_KEY) ?? riderWeightKg ?? DEFAULT_RIDER_KG));
    setLoadedId(id);
    // Only a change of route loads its settings
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!course || loadedId !== id) return null;
  const riderKg = Number(weight.replace(",", "."));
  const weightOk = riderKg >= 30 && riderKg <= 200;

  return {
    isLap: course.is_lap,
    laps,
    setLaps,
    weight,
    setWeight,
    weightOk,
    request,
    generate: (athlete, level) => {
      if (!weightOk) return;
      const next = { athlete, level, laps: course.is_lap ? laps : 1, riderKg, seed: (request?.seed ?? 0) + 1 };
      setRequest(next);
      save(workoutKey(course.id), next);
      save(WEIGHT_KEY, riderKg);
    },
  };
}
