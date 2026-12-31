"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Header } from "@/components/header";
import { InputPanel } from "@/components/input-panel";
import { PowerChart } from "@/components/power-chart";
import { SectorTable } from "@/components/sector-table";
import { XSSDonut } from "@/components/xss-donut";
import { SummaryCard } from "@/components/summary-card";
import { ExportButtons } from "@/components/export-buttons";
import { useAthleteProfile } from "@/hooks/use-athlete-profile";
import { useWorkout } from "@/hooks/use-workout";
import { useCourseViewSetting } from "@/hooks/use-course-view-setting";
import { useSavedCourses } from "@/hooks/use-saved-courses";
import { useZwiftSetup } from "@/modules/zwift-route/use-zwift-setup";
import type { CourseWorkout } from "@/modules/course-view/types";

// Optional module: its code is requested only when the switch is on
const CourseView = dynamic(() => import("@/modules/course-view/course-view"), { ssr: false });

// Opened when the rider picks a Zwift route they added
const ZwiftRoutePage = dynamic(() => import("@/modules/zwift-route/zwift-route-page"), { ssr: false });

const BIKE_WEIGHT_KG = 8;

export default function DashboardPage() {
  // Athlete profile (persisted)
  const {
    profile,
    updateField,
    isLoaded,
    isValid,
    validationErrors,
    tier,
    setTier,
    ftpInputs,
    updateFtpField,
    estimateInputs,
    updateEstimateField,
    derivedSignature,
  } = useAthleteProfile();

  // Workout config state
  const [raceId, setRaceId] = useState("tour-of-flanders");
  const [difficulty, setDifficulty] = useState<"L1" | "L2" | "L3">("L2");
  const [durationMin, setDurationMin] = useState(90);

  // Set when the chosen course is a Zwift route
  const chosen = useSavedCourses().find((c) => c.id === raceId)?.file;
  const zwiftCourse = chosen?.type === "zwift_route" ? chosen.course : null;

  // Workout generation
  const workout = useWorkout();

  // Optional course view (reads the finished workout, never changes it)
  const [courseViewOn, setCourseViewOn] = useCourseViewSetting();
  const { timeline, skeleton, athlete, raceId: riddenRaceId, blueprint, storySeed } = workout;
  const riderWeightKg = tier === "estimate" ? estimateInputs.bodyWeightKg : undefined;
  const courseWorkout = useMemo<CourseWorkout | null>(
    () =>
      courseViewOn && timeline && skeleton && athlete && riddenRaceId
        ? {
            raceId: riddenRaceId,
            storySeed,
            timeline,
            skeleton,
            athlete,
            blueprint,
            systemWeightKg: riderWeightKg ? riderWeightKg + BIKE_WEIGHT_KG : undefined,
          }
        : null,
    [courseViewOn, timeline, skeleton, athlete, riddenRaceId, blueprint, storySeed, riderWeightKg],
  );

  const zwift = useZwiftSetup(zwiftCourse, riderWeightKg);

  const handleGenerate = () => {
    if (zwiftCourse) {
      zwift?.generate({ PP: profile.PP, HIE: profile.HIE * 1000, CP: profile.CP }, difficulty);
      return;
    }
    workout.generate({
      name: profile.name,
      PP: profile.PP,
      HIE: profile.HIE,
      CP: profile.CP,
      raceId,
      difficulty,
      durationMin,
    });
  };

  // Don't render until profile is loaded from localStorage
  if (!isLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="font-mono text-sm text-muted-foreground animate-pulse">
          Loading...
        </div>
      </div>
    );
  }

  const hasResults =
    workout.chartData && workout.raceStoryData && workout.timeline && workout.diagnostics;

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        athleteName={profile.name}
        courseViewOn={courseViewOn}
        onCourseViewChange={setCourseViewOn}
      />

      <main className="flex flex-1 flex-col gap-5 p-5 lg:flex-row">
        {/* Left Sidebar — Input Panel */}
        <InputPanel
          profile={profile}
          onUpdateField={updateField}
          validationErrors={validationErrors}
          isValid={isValid}
          isGenerating={workout.isGenerating}
          onGenerate={handleGenerate}
          difficulty={difficulty}
          onDifficultyChange={setDifficulty}
          durationMin={durationMin}
          onDurationChange={setDurationMin}
          zwift={zwift}
          raceId={raceId}
          onRaceChange={setRaceId}
          tier={tier}
          onTierChange={setTier}
          ftpInputs={ftpInputs}
          onUpdateFtpField={updateFtpField}
          estimateInputs={estimateInputs}
          onUpdateEstimateField={updateEstimateField}
          derivedSignature={derivedSignature}
        />

        {/* Main Content Area */}
        {zwiftCourse ? (
          <div className="flex-1 min-w-0">
            {zwift && <ZwiftRoutePage key={raceId} course={zwiftCourse} request={zwift.request} />}
          </div>
        ) : (
        <div className="flex flex-1 flex-col gap-5 min-w-0">
          {/* Error display */}
          {workout.error && (
            <div className="rounded border border-destructive/30 bg-destructive/10 p-4 animate-fade-in-up">
              <p className="font-heading text-sm font-bold uppercase tracking-wider text-destructive-text mb-1">
                Generation Failed
              </p>
              <p className="font-body text-xs text-destructive-text">
                {workout.error}
              </p>
            </div>
          )}

          {/* Power / MPA Timeline Chart */}
          <div className="min-h-[460px]">
            <PowerChart
              chartData={
                workout.chartData ?? {
                  dataPoints: [],
                  sectorBoundaries: [],
                  maxPower: 0,
                  maxTime: 0,
                }
              }
              cp={profile.CP}
            />
          </div>

          {/* Course view (optional module) */}
          {courseViewOn && <CourseView workout={courseWorkout} />}

          {/* Results */}
          {hasResults && (
            <>
              {/* Export — prominent position */}
              <ExportButtons
                timeline={workout.timeline!}
                diagnostics={workout.diagnostics!}
                athlete={workout.athlete!}
                courseWorkout={courseWorkout}
              />

              {/* Two-column: left (Energy + Summary), right (Race Story) */}
              <div className="grid gap-5 lg:grid-cols-2">
                {/* Left: stacked cards */}
                <div className="flex flex-col gap-5">
                  <XSSDonut xss={workout.timeline!.actual_xss} />
                  <SummaryCard
                    timeline={workout.timeline!}
                    diagnostics={workout.diagnostics!}
                  />
                </div>

                {/* Right: Race Story */}
                <SectorTable data={workout.raceStoryData!} />
              </div>
            </>
          )}
        </div>
        )}
      </main>
    </div>
  );
}
