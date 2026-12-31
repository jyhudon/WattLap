import type { HeightProfile } from "./types.js";

export const lengthKm = (p: HeightProfile): number =>
  ((p.altitude_m.length - 1) * p.step_m) / 1000;

/** Height at a distance. Outside the profile: undefined. */
export function heightAt(p: HeightProfile, km: number): number | undefined {
  const at = (km * 1000) / p.step_m;
  const last = p.altitude_m.length - 1;
  if (at < -0.5 || at > last + 0.5) return undefined;
  const x = Math.min(Math.max(at, 0), last);
  const i = Math.min(Math.floor(x), last - 1);
  const a = p.altitude_m[i]!;
  return a + (p.altitude_m[i + 1]! - a) * (x - i);
}

export function rise(p: HeightProfile, fromKm: number, toKm: number): number | undefined {
  const a = heightAt(p, fromKm);
  const b = heightAt(p, toKm);
  return a === undefined || b === undefined ? undefined : b - a;
}

export function climbedM(p: HeightProfile): number {
  let sum = 0;
  for (let i = 1; i < p.altitude_m.length; i++) {
    sum += Math.max(0, p.altitude_m[i]! - p.altitude_m[i - 1]!);
  }
  return sum;
}

/** Steepest rise in percent over about `overM` metres, and where it is. */
export function steepest(p: HeightProfile, overM = 100): { pct: number; km: number } {
  const n = Math.max(1, Math.round(overM / p.step_m));
  let best = { pct: 0, km: 0 };
  for (let i = n; i < p.altitude_m.length; i++) {
    const pct = (Math.abs(p.altitude_m[i]! - p.altitude_m[i - n]!) / (n * p.step_m)) * 100;
    if (pct > best.pct) best = { pct, km: ((i - n) * p.step_m) / 1000 };
  }
  return best;
}

/**
 * Turn the track of a GPX file into a height profile at even steps.
 * Throws a message for the rider when the file has no usable track.
 */
export function profileFromGpx(gpx: string, stepM = 50): HeightProfile {
  const points: { lat: number; lon: number; ele: number }[] = [];
  const point = /<((?:\w+:)?(?:trkpt|rtept))\b([^>]*)>([\s\S]*?)<\/\1>/g;
  for (const [, , attrs = "", body = ""] of gpx.matchAll(point)) {
    const lat = Number(/\blat\s*=\s*["']([^"']+)/.exec(attrs)?.[1]);
    const lon = Number(/\blon\s*=\s*["']([^"']+)/.exec(attrs)?.[1]);
    const ele = Number(/<(?:\w+:)?ele>\s*([^<\s]+)/.exec(body)?.[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Number.isFinite(ele)) {
      points.push({ lat, lon, ele });
    }
  }
  if (points.length < 10) {
    throw new Error("This GPX file has no track with heights, so it can't be used as a profile.");
  }

  const rad = Math.PI / 180;
  const dist = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const h =
      Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
    dist.push(dist[i - 1]! + 2 * 6371000 * Math.asin(Math.sqrt(h)));
  }
  const total = dist.at(-1)!;
  if (total < 1000) throw new Error("The track in this GPX file is shorter than 1 km.");
  if (points.every((p) => p.ele === points[0]!.ele)) {
    throw new Error("Every point in this GPX file has the same height, so it can't be used as a profile.");
  }

  const altitude_m: number[] = [];
  let j = 1;
  for (let d = 0; d <= total; d += stepM) {
    while (j < dist.length - 1 && dist[j]! < d) j++;
    const span = dist[j]! - dist[j - 1]!;
    const f = span > 0 ? (d - dist[j - 1]!) / span : 0;
    const h = points[j - 1]!.ele + (points[j]!.ele - points[j - 1]!.ele) * Math.min(1, Math.max(0, f));
    altitude_m.push(Math.round(h * 10) / 10);
  }
  return { step_m: stepM, altitude_m };
}
