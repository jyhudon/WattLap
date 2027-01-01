"use client";

import { useState } from "react";
import type { RideSettings } from "@wattlap/trainer";
import { CADENCE_LIMITS } from "./storage";

const DIFFICULTIES = [50, 75, 100];

export function RideSettingsForm({ settings, onChange }: { settings: RideSettings; onChange: (s: RideSettings) => void }) {
  const [low, setLow] = useState(String(settings.cadence.low));
  const [high, setHigh] = useState(String(settings.cadence.high));

  const valid = (l: number, h: number) => l >= CADENCE_LIMITS.low && h <= CADENCE_LIMITS.high && h - l >= CADENCE_LIMITS.narrowest;
  const change = (l: string, h: string) => {
    setLow(l);
    setHigh(h);
    if (valid(Number(l), Number(h))) onChange({ ...settings, cadence: { low: Number(l), high: Number(h) } });
  };
  const field = "h-11 w-20 rounded border border-border bg-card px-2 text-center font-mono text-lg";

  return (
    <div className="flex flex-col items-center gap-3 font-body text-base">
      <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
        <div className="flex items-center gap-2" role="group" aria-label="Your cadence range">
          <span>Your cadence</span>
          <input className={field} type="number" aria-label="Lowest cadence" value={low} onChange={(e) => change(e.target.value, high)} />
          <span>to</span>
          <input className={field} type="number" aria-label="Highest cadence" value={high} onChange={(e) => change(low, e.target.value)} />
          <span>rpm</span>
        </div>
        <label className="flex items-center gap-2">
          Slope you feel
          <select
            className="h-11 rounded border border-border bg-card px-2"
            value={settings.difficultyPct}
            onChange={(e) => onChange({ ...settings, difficultyPct: Number(e.target.value) })}
          >
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d}%
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="max-w-xl text-sm opacity-80">
        {valid(Number(low), Number(high))
          ? "The gears keep you in this range on the flat, and about 7 rpm lower on steep climbs."
          : `Enter a range between ${CADENCE_LIMITS.low} and ${CADENCE_LIMITS.high} rpm, at least ${CADENCE_LIMITS.narrowest} rpm wide.`}
      </p>
    </div>
  );
}
