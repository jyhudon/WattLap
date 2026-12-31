"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import type { PowerTimeline, WorkoutDiagnostics, FitnessSignature } from "@wattlap/core";
import { downloadZWO } from "@/lib/export-zwo";
import { downloadMRC } from "@/lib/export-mrc";
import { downloadFIT } from "@/lib/export-fit";
import type { CourseWorkout } from "@/modules/course-view/types";

interface ExportButtonsProps {
  timeline: PowerTimeline;
  diagnostics: WorkoutDiagnostics;
  athlete: FitnessSignature;
  /** Set when the course view is on: offers race notes in the ZWO file */
  courseWorkout?: CourseWorkout | null;
}

export function ExportButtons({ timeline, athlete, courseWorkout }: ExportButtonsProps) {
  const [withNotes, setWithNotes] = useState(false);

  const handleZWO = async () => {
    if (!courseWorkout || !withNotes) return downloadZWO(timeline, athlete.CP);
    const { downloadZWOWithNotes } = await import("@/modules/course-view/build");
    downloadZWOWithNotes(courseWorkout);
  };

  return (
    <div
      className="rounded border border-border bg-card p-4 card-glow animate-fade-in-up"
      style={{ animationDelay: "150ms" }}
    >
      <h2 className="font-heading text-sm font-bold uppercase tracking-[0.1em] text-[#C5BCA1] mb-3">
        Download Workout
      </h2>
      <div className="flex gap-3">
        <button
          className="ghost-btn"
          onClick={handleZWO}
        >
          <Download className="h-3.5 w-3.5" />
          ZWO
        </button>
        <button
          className="ghost-btn"
          onClick={() => downloadMRC(timeline, athlete.CP)}
        >
          <Download className="h-3.5 w-3.5" />
          MRC / ERG
        </button>
        <button
          className="ghost-btn"
          onClick={() => downloadFIT(timeline, athlete.CP)}
        >
          <Download className="h-3.5 w-3.5" />
          FIT
        </button>
      </div>
      {courseWorkout && (
        <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 font-body text-sm">
          <input
            type="checkbox"
            checked={withNotes}
            onChange={(e) => setWithNotes(e.target.checked)}
            className="h-4 w-4 accent-[#C5BCA1]"
          />
          Include race notes in the ZWO file
        </label>
      )}
    </div>
  );
}
