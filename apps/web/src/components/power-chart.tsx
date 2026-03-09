"use client";

import { useMemo } from "react";
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ReferenceArea,
  ResponsiveContainer,
  Cell,
} from "recharts";
import type { TransformedChartData } from "@/lib/chart-transforms";
import { formatChartTime } from "@/lib/format";

interface PowerChartProps {
  chartData: TransformedChartData;
  cp: number;
}

function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;

  const data = payload[0]?.payload;
  if (!data) return null;

  return (
    <div
      className="rounded border border-[#8B7355] bg-[#524D48] p-3 shadow-xl"
      style={{ borderLeftWidth: "3px", borderLeftColor: data.zoneColor }}
    >
      {/* Event name header (if within an event) */}
      {data.eventType && data.eventType !== "recovery" && (
        <p className="font-heading text-xs font-bold uppercase tracking-wider mb-1.5"
           style={{ color: data.zoneColor }}>
          {data.eventType}
        </p>
      )}
      <p className="font-mono text-xs text-[#8B7355] mb-1.5">
        {formatChartTime(data.time_s)}
      </p>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="font-body text-xs uppercase tracking-wider text-[#C5BCA1]">Power</span>
          <span className="font-mono text-sm font-medium" style={{ color: data.zoneColor }}>
            {data.power}W
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-body text-xs uppercase tracking-wider text-[#C5BCA1]">MPA</span>
          <span className="font-mono text-sm font-medium text-white/80">
            {data.mpa}W
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-body text-xs uppercase tracking-wider text-[#C5BCA1]">Zone</span>
          <span className="font-body text-xs" style={{ color: data.zoneColor }}>
            {data.zoneName}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="font-body text-xs uppercase tracking-wider text-[#C5BCA1]">Sector</span>
          <span className="font-body text-xs text-foreground">
            {data.sectorName}
          </span>
        </div>
      </div>
    </div>
  );
}

export function PowerChart({ chartData, cp }: PowerChartProps) {
  const { dataPoints, sectorBoundaries, maxPower } = chartData;

  // Alternate sector background tints (earthy)
  const sectorColors = [
    "rgba(139, 115, 85, 0.05)",
    "rgba(82, 77, 72, 0.05)",
  ];

  const yMax = Math.ceil(maxPower / 100) * 100 + 50;

  // Calculate tick interval for X axis (every 5 minutes)
  const xTicks = useMemo(() => {
    if (dataPoints.length === 0) return [];
    const maxTime = dataPoints[dataPoints.length - 1]!.time_s;
    const interval = 300; // 5 minutes
    const ticks: number[] = [];
    for (let t = 0; t <= maxTime; t += interval) {
      ticks.push(t);
    }
    return ticks;
  }, [dataPoints]);

  if (dataPoints.length === 0) {
    return (
      <div className="flex h-full items-center justify-center rounded border border-border bg-card card-glow">
        <div className="text-center">
          <p className="font-heading text-lg font-bold uppercase tracking-wider text-[#8B7355]/50 mb-1">
            Power / MPA Timeline
          </p>
          <p className="font-body text-sm text-[#8B7355]/40">
            Configure your athlete signature and generate a workout to see the chart
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded border border-border bg-card p-4 card-glow animate-fade-in-up">
      <h2 className="font-heading text-sm font-bold uppercase tracking-[0.1em] text-[#C5BCA1] mb-3">
        Power / MPA Timeline
      </h2>
      <ResponsiveContainer width="100%" height={400}>
        <ComposedChart
          data={dataPoints}
          margin={{ top: 10, right: 10, bottom: 10, left: 10 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="#8B7355"
            strokeOpacity={0.2}
          />

          {/* Sector background areas (no labels — labels on boundary lines) */}
          {sectorBoundaries.map((sector, i) => (
            <ReferenceArea
              key={`sector-${i}`}
              x1={sector.startTime}
              x2={sector.endTime}
              fill={sectorColors[i % 2]}
              fillOpacity={1}
            />
          ))}

          {/* Sector boundary lines with labels */}
          {sectorBoundaries.map((sector, i) => (
            <ReferenceLine
              key={`sector-line-${i}`}
              x={sector.startTime}
              stroke="#8B7355"
              strokeOpacity={0.4}
              strokeDasharray="4 3"
              label={{
                value: `S${i + 1}`,
                position: "insideTopLeft",
                fill: "#C5BCA1",
                fontSize: 9,
                fontFamily: "var(--font-jetbrains-mono)",
                offset: 2,
              }}
            />
          ))}

          <XAxis
            dataKey="time_s"
            tickFormatter={formatChartTime}
            ticks={xTicks}
            tick={{
              fill: "#8B7355",
              fontSize: 11,
              fontFamily: "var(--font-jetbrains-mono)",
            }}
            axisLine={{ stroke: "#8B7355", strokeOpacity: 0.3 }}
            tickLine={{ stroke: "#8B7355", strokeOpacity: 0.3 }}
          />
          <YAxis
            domain={[0, yMax]}
            tick={{
              fill: "#8B7355",
              fontSize: 11,
              fontFamily: "var(--font-jetbrains-mono)",
            }}
            axisLine={{ stroke: "#8B7355", strokeOpacity: 0.3 }}
            tickLine={{ stroke: "#8B7355", strokeOpacity: 0.3 }}
            label={{
              value: "Watts",
              angle: -90,
              position: "insideLeft",
              fill: "#8B7355",
              fontSize: 11,
              fontFamily: "var(--font-ibm-plex-sans)",
            }}
          />

          <Tooltip content={<CustomTooltip />} />

          {/* CP reference line */}
          <ReferenceLine
            y={cp}
            stroke="#C5BCA1"
            strokeDasharray="8 4"
            strokeOpacity={0.5}
            label={{
              value: `CP ${cp}W`,
              position: "right",
              fill: "#C5BCA1",
              fontSize: 10,
              fontFamily: "var(--font-jetbrains-mono)",
            }}
          />

          {/* Power bars — zone-colored */}
          <Bar dataKey="power" barSize={2} isAnimationActive={true} animationDuration={1500}>
            {dataPoints.map((point, index) => (
              <Cell key={`bar-${index}`} fill={point.zoneColor} fillOpacity={0.85} />
            ))}
          </Bar>

          {/* MPA curve overlay */}
          <Line
            type="monotone"
            dataKey="mpa"
            stroke="rgba(241, 245, 249, 0.7)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={true}
            animationDuration={2000}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
