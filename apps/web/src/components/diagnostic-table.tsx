"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import type { WorkoutDiagnostics } from "@wattlap/core";
import { formatDecimal } from "@/lib/format";
import { GRADE_COLORS } from "@/lib/constants";

interface DiagnosticTableProps {
  diagnostics: WorkoutDiagnostics;
}

const SECTOR_NAMES: Record<string, string> = {
  "1": "Neutral",
  "2": "Transition",
  "3": "Race Ignites",
  "4": "Pre-Finale",
  "5": "Finale",
};

function rateCell(target: number, actual: number) {
  const pct = target > 0 ? (actual / target) * 100 : 100;
  const isOk = pct >= 80 && pct <= 120;
  return {
    text: formatDecimal(actual, 0),
    color: isOk ? "#22C55E" : "#EF4444",
  };
}

export function DiagnosticTable({ diagnostics }: DiagnosticTableProps) {
  return (
    <div
      className="rounded-lg border border-border bg-card card-glow animate-fade-in-up overflow-hidden"
      style={{ animationDelay: "200ms" }}
    >
      <div className="px-4 pt-4 pb-2">
        <h2 className="font-heading text-sm font-bold uppercase tracking-wider text-muted-foreground">
          Sector Diagnostics
        </h2>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="font-body text-xs text-muted-foreground w-8">
                #
              </TableHead>
              <TableHead className="font-body text-xs text-muted-foreground">
                Sector
              </TableHead>
              <TableHead className="font-body text-xs text-muted-foreground text-right">
                Low/h
              </TableHead>
              <TableHead className="font-body text-xs text-muted-foreground text-right">
                High/h
              </TableHead>
              <TableHead className="font-body text-xs text-muted-foreground text-right">
                Peak/h
              </TableHead>
              <TableHead className="font-body text-xs text-muted-foreground text-right">
                Total/h
              </TableHead>
              <TableHead className="font-body text-xs text-muted-foreground text-right">
                Focus
              </TableHead>
              <TableHead className="font-body text-xs text-muted-foreground text-right">
                DS
              </TableHead>
              <TableHead className="font-body text-xs text-muted-foreground text-center">
                Grade
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {diagnostics.sector_reports.map((report, idx) => {
              const name =
                SECTOR_NAMES[report.sector_id] ??
                `Sector ${report.sector_id}`;
              const gradeColor = GRADE_COLORS[report.grade] ?? "#64748B";

              const low = rateCell(
                report.xss_rate_target.low,
                report.xss_rate_actual.low,
              );
              const high = rateCell(
                report.xss_rate_target.high,
                report.xss_rate_actual.high,
              );
              const peak = rateCell(
                report.xss_rate_target.peak,
                report.xss_rate_actual.peak,
              );
              const total = rateCell(
                report.xss_rate_target.total,
                report.xss_rate_actual.total,
              );

              return (
                <TableRow
                  key={idx}
                  className="border-border hover:bg-white/[0.02] transition-colors duration-150"
                >
                  <TableCell className="font-mono text-xs tabular-nums">
                    {idx + 1}
                  </TableCell>
                  <TableCell className="font-body text-sm text-foreground">
                    {name}
                  </TableCell>
                  {/* XSS/h: target (dim) / actual (colored) */}
                  <TableCell className="font-mono text-xs tabular-nums text-right">
                    <span className="text-muted-foreground">
                      {formatDecimal(report.xss_rate_target.low, 0)}
                    </span>
                    {" / "}
                    <span style={{ color: low.color }}>{low.text}</span>
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums text-right">
                    <span className="text-muted-foreground">
                      {formatDecimal(report.xss_rate_target.high, 0)}
                    </span>
                    {" / "}
                    <span style={{ color: high.color }}>{high.text}</span>
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums text-right">
                    <span className="text-muted-foreground">
                      {formatDecimal(report.xss_rate_target.peak, 0)}
                    </span>
                    {" / "}
                    <span style={{ color: peak.color }}>{peak.text}</span>
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums text-right">
                    <span className="text-muted-foreground">
                      {formatDecimal(report.xss_rate_target.total, 0)}
                    </span>
                    {" / "}
                    <span style={{ color: total.color }}>{total.text}</span>
                  </TableCell>
                  <TableCell className="font-mono text-sm tabular-nums text-right text-foreground">
                    {report.focus_duration_s}s
                  </TableCell>
                  <TableCell className="font-mono text-sm tabular-nums text-right text-foreground">
                    {formatDecimal(report.ds_at_sector_end, 0)}
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge
                      variant="outline"
                      className="font-mono text-xs px-2 py-0 border"
                      style={{
                        color: gradeColor,
                        borderColor: gradeColor + "40",
                        backgroundColor: gradeColor + "10",
                      }}
                    >
                      {report.grade}
                    </Badge>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
