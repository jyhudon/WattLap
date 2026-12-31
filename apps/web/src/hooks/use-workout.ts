"use client";

import { useState, useCallback } from "react";
import type { PowerTimeline, WorkoutDiagnostics, FitnessSignature, CourseSkeleton, RawRaceBlueprint } from "@wattlap/core";
import {
  generateWorkout,
  type GenerateWorkoutInput,
} from "@/lib/workout-generator";
import {
  transformTimelineToChartData,
  extractSectorTableData,
  extractRaceStoryData,
  type TransformedChartData,
  type SectorTableRow,
  type RaceStoryRow,
} from "@/lib/chart-transforms";

export interface WorkoutState {
  isGenerating: boolean;
  error: string | null;
  timeline: PowerTimeline | null;
  diagnostics: WorkoutDiagnostics | null;
  athlete: FitnessSignature | null;
  skeleton: CourseSkeleton | null;
  /** Race this result was generated for */
  raceId: string | null;
  /** Race file behind this result */
  blueprint: RawRaceBlueprint | undefined;
  /** Picks the race story of the course view */
  storySeed: number;
  chartData: TransformedChartData | null;
  sectorTableData: SectorTableRow[] | null;
  raceStoryData: RaceStoryRow[] | null;
}

/**
 * Hook for workout generation state machine.
 */
export function useWorkout() {
  const [state, setState] = useState<WorkoutState>({
    isGenerating: false,
    error: null,
    timeline: null,
    diagnostics: null,
    athlete: null,
    skeleton: null,
    raceId: null,
    blueprint: undefined,
    storySeed: 0,
    chartData: null,
    sectorTableData: null,
    raceStoryData: null,
  });

  const generate = useCallback((input: GenerateWorkoutInput) => {
    setState((prev) => ({
      ...prev,
      isGenerating: true,
      error: null,
    }));

    // Use setTimeout to avoid blocking the UI during generation
    setTimeout(() => {
      try {
        const { result, athlete, skeleton, blueprint } = generateWorkout(input);

        // Transform data for visualization
        const chartData = transformTimelineToChartData(
          result.timeline,
          result.diagnostics,
          athlete,
          skeleton,
        );
        const sectorTableData = extractSectorTableData(
          result.timeline,
          result.diagnostics,
          skeleton,
        );
        const raceStoryData = extractRaceStoryData(
          result.timeline,
          result.diagnostics,
          skeleton,
          athlete,
        );

        setState({
          isGenerating: false,
          error: null,
          timeline: result.timeline,
          diagnostics: result.diagnostics,
          athlete,
          skeleton,
          raceId: input.raceId,
          blueprint,
          storySeed: Date.now() % 2 ** 31,
          chartData,
          sectorTableData,
          raceStoryData,
        });
      } catch (err) {
        setState((prev) => ({
          ...prev,
          isGenerating: false,
          error:
            err instanceof Error
              ? err.message
              : "An unexpected error occurred during workout generation",
        }));
      }
    }, 50); // Small delay to let the loading state render
  }, []);

  const reset = useCallback(() => {
    setState({
      isGenerating: false,
      error: null,
      timeline: null,
      diagnostics: null,
      athlete: null,
      skeleton: null,
      raceId: null,
      blueprint: undefined,
      storySeed: 0,
      chartData: null,
      sectorTableData: null,
      raceStoryData: null,
    });
  }, []);

  return {
    ...state,
    generate,
    reset,
  };
}
