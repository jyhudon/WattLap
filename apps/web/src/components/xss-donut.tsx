"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import type { XSSBreakdown } from "@wattlap/core";
import { XSS_COLORS } from "@/lib/constants";
import { formatDecimal } from "@/lib/format";

interface XSSDonutProps {
  xss: XSSBreakdown;
}

function CustomTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const data = payload[0];
  return (
    <div className="rounded border border-[#8B7355] bg-[#524D48] px-3 py-2 shadow-xl">
      <div className="flex items-center gap-2">
        <div
          className="h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: data.payload.fill }}
        />
        <span className="font-body text-xs text-[#C5BCA1]">
          {data.name}
        </span>
        <span className="font-mono text-sm font-medium text-foreground">
          {formatDecimal(data.value)}
        </span>
      </div>
    </div>
  );
}

export function XSSDonut({ xss }: XSSDonutProps) {
  const data = [
    { name: "Low (Aerobic)", value: xss.low, color: XSS_COLORS.low },
    { name: "High (Glycolytic)", value: xss.high, color: XSS_COLORS.high },
    { name: "Peak (PCr)", value: xss.peak, color: XSS_COLORS.peak },
  ];

  const total = xss.total;

  return (
    <div className="rounded border border-border bg-card p-4 card-glow animate-fade-in-up"
         style={{ animationDelay: "200ms" }}>
      <h2 className="font-heading text-sm font-bold uppercase tracking-[0.1em] text-[#C5BCA1] mb-2">
        Energy System
      </h2>

      <div className="relative">
        <ResponsiveContainer width="100%" height={180}>
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={50}
              outerRadius={72}
              paddingAngle={3}
              dataKey="value"
              isAnimationActive={true}
              animationDuration={1000}
              animationBegin={200}
            >
              {data.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.color} strokeWidth={0} />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
          </PieChart>
        </ResponsiveContainer>

        {/* Center label */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="font-mono text-2xl font-medium text-foreground tabular-nums">
            {formatDecimal(total)}
          </span>
          <span className="font-body text-[10px] uppercase tracking-[0.15em] text-[#8B7355]">
            Total XSS
          </span>
        </div>
      </div>

      {/* Legend */}
      <div className="mt-2 space-y-1.5">
        {data.map((entry) => {
          const pct = total > 0 ? (entry.value / total) * 100 : 0;
          return (
            <div key={entry.name} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: entry.color }}
                />
                <span className="font-body text-xs text-[#C5BCA1]">
                  {entry.name}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs tabular-nums text-foreground">
                  {formatDecimal(entry.value)}
                </span>
                <span className="font-mono text-[10px] tabular-nums text-[#8B7355] w-8 text-right">
                  {formatDecimal(pct, 0)}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
