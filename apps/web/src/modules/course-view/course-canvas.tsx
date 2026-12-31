"use client";

import { useEffect, useRef } from "react";
import type { CourseModel } from "@wattlap/course-model";
import { getZoneColor } from "@/lib/constants";

interface CourseCanvasProps {
  model: CourseModel;
  cp: number;
  /** Course seconds shown at the left and right edges */
  fromS: number;
  toS: number;
  riderS?: number;
  labelSize: number;
  className?: string;
}

const SURFACE_COLORS = { tarmac: "#8A857F", cobbles: "#C5BCA1", gravel: "#F1E9D2" } as const;

/** Side view of the road: height, effort colour, surface, names and rider. */
export function CourseCanvas(props: CourseCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    if (ref.current) draw(ref.current, props);
  });

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => draw(canvas, latest.current));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={`${props.model.raceName} course profile`}
      className={`block h-full w-full font-body ${props.className ?? ""}`}
    />
  );
}

function draw(canvas: HTMLCanvasElement, p: CourseCanvasProps): void {
  const ctx = canvas.getContext("2d");
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!ctx || w === 0 || h === 0) return;
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const { samples, features, totalSeconds } = p.model;
  const span = Math.max(1, p.toS - p.fromS);
  const xAt = (s: number) => ((s - p.fromS) / span) * w;
  /** Height between samples, so a slow-moving window stays smooth */
  const heightAt = (s: number) => {
    const c = Math.min(totalSeconds - 1, Math.max(0, s));
    const i = Math.floor(c);
    const a = samples[i]!.heightM;
    return a + ((samples[i + 1]?.heightM ?? a) - a) * (c - i);
  };

  const first = Math.max(0, Math.floor(p.fromS));
  const last = Math.min(totalSeconds - 1, Math.ceil(p.toS));
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = first; i <= last; i++) {
    lo = Math.min(lo, samples[i]!.heightM);
    hi = Math.max(hi, samples[i]!.heightM);
  }
  // At least 60 m of range, so a flat road looks flat
  const range = Math.max(60, hi - lo) * 1.05;
  const labelSpace = p.labelSize * 3.4;
  const floor = h * 0.18;
  const yAt = (m: number) => h - floor - ((m - lo) / range) * (h - floor - labelSpace);

  const x0 = Math.max(0, Math.floor(xAt(0)));
  const x1 = Math.min(w, Math.ceil(xAt(totalSeconds)));
  const road = Math.max(3, p.labelSize * 0.32);
  for (let x = x0; x < x1; x++) {
    const s = p.fromS + ((x + 0.5) / w) * span;
    const sample = samples[Math.min(totalSeconds - 1, Math.max(0, Math.floor(s)))]!;
    const y = yAt(heightAt(s));
    ctx.fillStyle = getZoneColor(sample.targetW, p.cp);
    ctx.fillRect(x, y, 1, h - y);
    ctx.fillStyle = SURFACE_COLORS[sample.surface];
    ctx.fillRect(x, y - road, 1, road);
    // Broken edge for cobbles and gravel, fixed to the road
    const grain = sample.surface === "cobbles" ? 2 : sample.surface === "gravel" ? 1 : 0;
    if (grain && Math.floor(s * (grain === 2 ? 1 : 2)) % 2 === 0) ctx.fillRect(x, y - road * 1.7, 1, road);
  }

  const family = getComputedStyle(canvas).fontFamily;
  ctx.font = `600 ${p.labelSize}px ${family}`;
  ctx.textBaseline = "alphabetic";
  let freeFrom = 0;
  for (const f of features) {
    if (f.endS < p.fromS || f.startS > p.toS) continue;
    const start = xAt(Math.max(f.startS, p.fromS));
    const width = ctx.measureText(f.name).width;
    const x = Math.min(Math.max(2, start), w - width - 2);
    if (x < freeFrom) continue;
    freeFrom = x + width + p.labelSize;
    ctx.strokeStyle = "rgba(241,245,249,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(start + 0.5, p.labelSize * 1.6);
    ctx.lineTo(start + 0.5, yAt(heightAt(Math.max(f.startS, p.fromS))) - road);
    ctx.stroke();
    ctx.fillStyle = "#F1F5F9";
    ctx.fillText(f.name, x, p.labelSize * 1.2);
  }

  if (p.riderS !== undefined) {
    const x = xAt(p.riderS);
    const y = yAt(heightAt(p.riderS));
    const r = Math.max(5, p.labelSize * 0.45);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(x - 1, y, 2, h - y);
    ctx.beginPath();
    ctx.arc(x, y - road - r, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#352D27";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
