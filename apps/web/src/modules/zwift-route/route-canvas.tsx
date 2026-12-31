"use client";

import { useEffect, useRef } from "react";
import type { RouteWorkout } from "@wattlap/zwift-routes";
import { getZoneColor } from "@/lib/constants";

interface RouteCanvasProps {
  workout: RouteWorkout;
  cp: number;
  /** Kilometres shown. The whole route when left out. */
  fromKm?: number;
  toKm?: number;
  riderKm?: number;
  labelSize?: number;
}

/** Side view of the route. The colour of the road is the target's power zone. */
export function RouteCanvas(props: RouteCanvasProps) {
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

  return <canvas ref={ref} role="img" aria-label={`${props.workout.name} profile, coloured by target power`} className="block h-full w-full font-body" />;
}

function draw(canvas: HTMLCanvasElement, { workout, cp, fromKm = 0, toKm = workout.km, riderKm, labelSize = 13 }: RouteCanvasProps): void {
  const ctx = canvas.getContext("2d");
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!ctx || w === 0 || h === 0) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.scale(dpr, dpr);

  const { profile, steps } = workout;
  const xAt = (km: number) => ((km - fromKm) / (toKm - fromKm)) * w;
  const heightAt = (km: number) => {
    const at = Math.min(profile.length - 1, Math.max(0, km * 10));
    const i = Math.floor(at);
    return profile[i]! + ((profile[i + 1] ?? profile[i]!) - profile[i]!) * (at - i);
  };
  const seen = profile.slice(Math.max(0, Math.floor(fromKm * 10)), Math.ceil(toKm * 10) + 1);
  const lo = Math.min(...seen);
  // At least 60 m of range, so a flat road looks flat
  const range = Math.max(60, Math.max(...seen) - lo) * 1.05;
  const top = labelSize * 2.6;
  const yAt = (m: number) => h * 0.82 - ((m - lo) / range) * (h * 0.82 - top);

  let stepAt = 0;
  for (let x = Math.max(0, Math.floor(xAt(0))); x < Math.min(w, xAt(workout.km)); x++) {
    const km = fromKm + ((x + 0.5) / w) * (toKm - fromKm);
    while (stepAt < steps.length - 1 && steps[stepAt]!.toKm <= km) stepAt++;
    const y = yAt(heightAt(km));
    ctx.fillStyle = getZoneColor(steps[stepAt]!.watts, cp);
    ctx.fillRect(x, y, 1, h - y);
  }

  ctx.font = `600 ${labelSize}px ${getComputedStyle(canvas).fontFamily}`;
  let freeFrom = 0;
  for (const s of steps) {
    if (s.kind === "road" || s.toKm < fromKm || s.fromKm > toKm) continue;
    const start = Math.max(0, xAt(s.fromKm));
    const width = ctx.measureText(s.label).width;
    const x = Math.min(Math.max(2, start), w - width - 2);
    if (x < freeFrom) continue;
    freeFrom = x + width + labelSize;
    ctx.fillStyle = "rgba(241,245,249,0.35)";
    ctx.fillRect(start, labelSize * 1.5, 1, Math.max(0, yAt(heightAt(Math.max(fromKm, s.fromKm))) - labelSize * 1.5));
    ctx.fillStyle = "#F1F5F9";
    ctx.fillText(s.label, x, labelSize * 1.1);
  }

  if (riderKm !== undefined) {
    const x = xAt(riderKm);
    const y = yAt(heightAt(riderKm));
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(x - 1, y, 2, h - y);
    ctx.beginPath();
    ctx.arc(x, y - 7, 7, 0, Math.PI * 2);
    ctx.fill();
  }
}
