"use client";

import { Download } from "lucide-react";
import type { PowerTimeline, WorkoutDiagnostics, FitnessSignature } from "@wattlap/core";
import { downloadZWO } from "@/lib/export-zwo";
import { downloadMRC } from "@/lib/export-mrc";
import { downloadFIT } from "@/lib/export-fit";

interface ExportButtonsProps {
  timeline: PowerTimeline;
  diagnostics: WorkoutDiagnostics;
  athlete: FitnessSignature;
}

export function ExportButtons({ timeline, athlete }: ExportButtonsProps) {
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
          onClick={() => downloadZWO(timeline, athlete.CP)}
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
    </div>
  );
}
