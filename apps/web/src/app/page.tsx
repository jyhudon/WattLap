"use client";

import { useState } from "react";
import { Header } from "@/components/header";
import { InputPanel } from "@/components/input-panel";
import { PowerChart } from "@/components/power-chart";
import { SectorTable } from "@/components/sector-table";
import { XSSDonut } from "@/components/xss-donut";
import { SummaryCard } from "@/components/summary-card";
import { ExportButtons } from "@/components/export-buttons";
import { useAthleteProfile } from "@/hooks/use-athlete-profile";
import { useWorkout } from "@/hooks/use-workout";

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

  // Workout generation
  const workout = useWorkout();

  const handleGenerate = () => {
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
      <Header athleteName={profile.name} />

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

          {/* Results */}
          {hasResults && (
            <>
              {/* Export — prominent position */}
              <ExportButtons
                timeline={workout.timeline!}
                diagnostics={workout.diagnostics!}
                athlete={workout.athlete!}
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
      </main>
    </div>
  );
}
