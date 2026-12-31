/**
 * Compares what a course file claims with the measured data that came with it,
 * and flags claims that can't be true. It never changes the course.
 *
 * Without measured data a wrong course can look fine: the 2024 Amstel file is
 * consistent with itself. So every feature also says what it was compared with.
 */
import { climbedM, heightAt, lengthKm, rise, steepest } from "./profile.js";
import type {
  CheckedFeature,
  CourseFile,
  FactCheck,
  Finding,
  HeightProfile,
  RaceCourse,
  SourcedFeature,
  ZwiftCourse,
} from "./types.js";

const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();

export function factCheck(file: CourseFile): FactCheck {
  return file.type === "race" ? checkRace(file.course) : checkZwift(file.course);
}

// ─── Real race ──────────────────────────────────────────────────────────────

/** How far a climb may sit from where the file puts it */
const PLACE_TOLERANCE_KM = 1.5;
/** A neutral start can shift every km of a recorded profile */
const MAX_SHIFT_KM = 20;

const HILLS = new Set(["climb", "short_climb", "wall", "gravel_climb", "paved_hill"]);

interface RaceFeature {
  row: number;
  name: string;
  type: string;
  km?: number;
  lengthKm?: number;
  gradientPct?: number;
}

function checkRace(race: RaceCourse): FactCheck {
  const findings: Finding[] = [];
  const say = (level: Finding["level"], text: string, row?: number) => findings.push({ level, text, row });
  const total = race.total_distance_km;
  const profile = race.measured?.profile;
  const sourced = race.measured?.features ?? [];

  const minutes = race.winner_time_min ?? race.total_duration_min;
  if (total && minutes) {
    const speed = total / (minutes / 60);
    if (speed < 15 || speed > 55) {
      say("wrong", `${f1(total)} km in ${minutes} minutes means ${f1(speed)} km/h. The distance or the winning time is wrong.`);
    }
  }

  const features: RaceFeature[] = [];
  let previousKm = -1;
  let hillsM = 0;
  const firstPassage = new Map<string, RaceFeature>();
  for (const sector of race.sectors) {
    for (const f of sector.features ?? []) {
      if (f.feature_type === "neutral_start") continue;
      const row = features.length;
      const item: RaceFeature = {
        row,
        name: f.name,
        type: f.feature_type,
        km: f.km_in_race,
        lengthKm: f.length_km,
        gradientPct: f.gradient_avg_pct,
      };
      features.push(item);
      const { km, lengthKm: len, gradientPct: pct } = item;

      if (km === undefined) say("look", `${f.name}: the file gives no km, so its place can't be checked.`, row);
      else {
        if (total && km + (len ?? 0) > total + 0.5) {
          say("wrong", `${f.name} ends at km ${f1(km + (len ?? 0))}, after the finish at km ${f1(total)}.`, row);
        }
        if (km < previousKm - 0.05) {
          say("look", `${f.name} (km ${f1(km)}) is listed after a feature at km ${f1(previousKm)}.`, row);
        }
        const { km_start: a, km_end: b } = sector;
        if ((a !== undefined && km < a - 0.5) || (b !== undefined && km > b + 0.5)) {
          say("look", `${f.name} (km ${f1(km)}) lies outside its sector, km ${a} to ${b}.`, row);
        }
        previousKm = Math.max(previousKm, km);
      }

      const isHill = HILLS.has(item.type);
      if (isHill && len && pct) {
        const gain = len * pct * 10;
        hillsM += gain;
        if (f.elevation_gain_m !== undefined && Math.abs(gain - f.elevation_gain_m) > 15 + 0.25 * gain) {
          say("look", `${f.name}: ${f1(len)} km at ${f1(pct)}% climbs ${Math.round(gain)} m, but the file says ${f.elevation_gain_m} m.`, row);
        }
        const slowest = f.duration_range_min?.[1];
        if (slowest && gain / (slowest / 60) > 2600) {
          say("look", `${f.name}: ${Math.round(gain)} m of climbing in ${slowest} min is faster than any professional.`, row);
        }
      }

      // "Cauberg — 2nd Passage" and "Paterberg (1st passage)" are the same hill
      const place = f.name.split(/\s+[—–-]\s+|\s*\(/)[0]!.toLowerCase();
      const first = firstPassage.get(place);
      if (!first) firstPassage.set(place, item);
      else if (
        isHill &&
        len && first.lengthKm && pct && first.gradientPct &&
        Math.abs(len * pct - first.lengthKm * first.gradientPct) > 0.3 * first.lengthKm * first.gradientPct
      ) {
        say("look", `${f.name}: length or gradient differs from its earlier passage.`, row);
      }
    }
  }

  const stated = race.total_elevation_gain_m;
  if (stated && hillsM > stated * 1.1) {
    say("wrong", `The listed climbs add up to ${Math.round(hillsM)} m, more than the race's ${stated} m in total.`);
  }

  // Compare with the height profile
  let shift = 0;
  let measured = new Map<number, HillMatch>();
  if (profile) {
    const len = lengthKm(profile);
    const hills = features.filter((f) => HILLS.has(f.type) && f.km !== undefined && f.lengthKm && f.gradientPct);
    const best = bestShift(profile, hills, total);
    shift = best.shift;
    measured = best.matches;
    if (total && Math.abs(len - shift - total) > Math.max(3, total * 0.03)) {
      const from = shift > 0 ? ` from km 0 of the race` : "";
      say("wrong", `The height profile is ${f1(len - shift)} km long${from}, but the file says ${f1(total)} km.`);
    }
    if (shift !== 0) {
      say("look", `The profile fits best when km 0 of the race is at km ${f1(shift)} of the profile. A neutral start explains that.`);
    }
    for (const hill of hills) {
      const m = measured.get(hill.row);
      const want = Math.round(hill.lengthKm! * hill.gradientPct! * 10);
      if (!m) say("wrong", `${hill.name}: the profile ends before km ${f1(hill.km!)}.`, hill.row);
      else if (!m.found) {
        say("wrong", `${hill.name}: no such climb near km ${f1(hill.km!)}. The road gains ${Math.round(m.gainM)} m there, and the file says ${want} m.`, hill.row);
      }
    }
  }

  // Compare with the published list
  const bySource = matchSources(features, sourced);
  const used = new Set(bySource.values());
  for (const f of features) {
    const s = bySource.get(f.row);
    if (!s || f.km === undefined) continue;
    const off = f.km - s.km;
    if (Math.abs(off) > PLACE_TOLERANCE_KM) {
      say("wrong", `${f.name} is at km ${f1(f.km)} in the file, but km ${f1(s.km)} in the source (${f1(Math.abs(off))} km apart).`, f.row);
    }
    if (f.gradientPct !== undefined && s.gradient_pct !== undefined && Math.abs(f.gradientPct - s.gradient_pct) > 1.5) {
      say("wrong", `${f.name}: ${f1(f.gradientPct)}% in the file, ${f1(s.gradient_pct)}% in the source.`, f.row);
    }
    if (f.lengthKm && s.length_km && Math.abs(f.lengthKm - s.length_km) > 0.2 + 0.2 * s.length_km) {
      say("wrong", `${f.name}: ${f1(f.lengthKm)} km long in the file, ${f1(s.length_km)} km in the source.`, f.row);
    }
  }
  for (const s of sourced) {
    if (!used.has(s)) say("look", `${s.name} (km ${f1(s.km)}) is in the source but not in the race file.`);
  }

  const checked = features.map((f): CheckedFeature => {
    const m = measured.get(f.row);
    const s = bySource.get(f.row);
    return {
      name: f.name,
      kind: f.type,
      km: f.km,
      lengthKm: f.lengthKm,
      gradientPct: f.gradientPct,
      evidence: m ? "profile" : s ? "source" : "none",
      measured: m?.found
        ? `km ${f1(m.km - shift)}, ${f1(m.gainM / f.lengthKm! / 10)}%`
        : s
          ? `km ${f1(s.km)}${s.gradient_pct !== undefined ? `, ${f1(s.gradient_pct)}%` : ""}`
          : undefined,
      source: s?.source,
    };
  });

  return {
    distanceKm: total,
    elevationM: stated,
    profile,
    profileStartKm: shift,
    profileSource: profile?.source,
    features: checked,
    findings,
  };
}

interface HillMatch {
  found: boolean;
  /** Km on the profile */
  km: number;
  gainM: number;
}

/** Best stretch of the hill's length within reach of where the file puts it */
function findHill(p: HeightProfile, hill: RaceFeature, shift: number): HillMatch | undefined {
  const centre = hill.km! + shift;
  const want = hill.lengthKm! * hill.gradientPct! * 10;
  let best: HillMatch | undefined;
  for (let km = centre - PLACE_TOLERANCE_KM; km <= centre + PLACE_TOLERANCE_KM; km += 0.05) {
    const gainM = rise(p, km, km + hill.lengthKm!);
    if (gainM !== undefined && (!best || gainM > best.gainM)) best = { found: false, km, gainM };
  }
  // Recorded heights are smoother than the published figures of short, steep hills
  if (best) best.found = best.gainM >= want * 0.65 - 3 && best.gainM <= want * 1.5 + 10;
  return best;
}

/** Tries the profile as it is, then shifted, and keeps a shift only if clearly better */
function bestShift(p: HeightProfile, hills: RaceFeature[], total?: number) {
  const at = (shift: number) => {
    const matches = new Map<number, HillMatch>();
    let found = 0;
    for (const h of hills) {
      const m = findHill(p, h, shift);
      if (m) matches.set(h.row, m);
      if (m?.found) found++;
    }
    return { shift, matches, found };
  };
  const plain = at(0);
  // Only a profile longer than the race can contain a neutral start
  const spare = total ? Math.min(MAX_SHIFT_KM, lengthKm(p) - total + 1) : 0;
  let best = plain;
  for (let s = 1; s <= spare; s++) {
    const next = at(s);
    if (next.found > best.found) best = next;
  }
  if (best.found < plain.found + Math.max(2, hills.length * 0.2)) return plain;
  // The search steps are 1 km: settle on what most hills agree on
  const off = hills
    .filter((h) => best.matches.get(h.row)?.found)
    .map((h) => best.matches.get(h.row)!.km - h.km!)
    .sort((a, b) => a - b);
  const fine = at(Math.round(off[off.length >> 1]! * 10) / 10);
  return fine.found >= best.found ? fine : best;
}

const plainName = (s: string): string =>
  s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, " ").trim();

/** Pairs features with source rows by name. Repeated climbs pair in race order. */
function matchSources(features: RaceFeature[], sourced: SourcedFeature[]): Map<number, SourcedFeature> {
  const out = new Map<number, SourcedFeature>();
  const left = [...sourced].sort((a, b) => a.km - b.km);
  for (const exact of [true, false]) {
    for (const f of features) {
      if (out.has(f.row)) continue;
      const base = plainName(f.name.split(/\s+[—–-]\s+|\s*\(/)[0]!);
      const i = left.findIndex((s) =>
        exact
          ? plainName(s.name) === plainName(f.name)
          : plainName(s.name.split(/\s+[—–-]\s+|\s*\(/)[0]!) === base,
      );
      if (i >= 0) out.set(f.row, left.splice(i, 1)[0]!);
    }
  }
  return out;
}

// ─── Zwift route ────────────────────────────────────────────────────────────

function checkZwift(c: ZwiftCourse): FactCheck {
  const findings: Finding[] = [];
  const say = (level: Finding["level"], text: string, row?: number) => findings.push({ level, text, row });
  const p = c.profile;
  const len = lengthKm(p);
  const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.15, b * 0.02);

  if (!close(len, c.distance_km)) {
    say("wrong", `The height profile is ${f1(len)} km long, but the file says ${f1(c.distance_km)} km.`);
  }
  const official = c.official;
  if (!official) say("look", "The file has no official Zwift distance to compare with.");
  else {
    if (!close(len, official.distance_km)) {
      const withLeadIn = official.lead_in_km && close(len, official.distance_km + official.lead_in_km);
      say(
        "wrong",
        withLeadIn
          ? `The profile still contains the lead-in: ${f1(len)} km instead of ${f1(official.distance_km)} km.`
          : `The profile is ${f1(len)} km long, but Zwift's figure is ${f1(official.distance_km)} km.`,
      );
    }
    const up = climbedM(p);
    if (official.elevation_m && Math.abs(up - official.elevation_m) > 20 + 0.15 * official.elevation_m) {
      say("look", `The profile climbs ${Math.round(up)} m, and Zwift's figure is ${official.elevation_m} m.`);
    }
  }
  const gap = Math.abs(p.altitude_m.at(-1)! - p.altitude_m[0]!);
  if (c.is_lap && gap > 5) {
    say("wrong", `The file calls this a lap, but it ends ${Math.round(gap)} m higher or lower than it starts.`);
  }
  const peak = steepest(p);
  if (peak.pct > 25) {
    say("look", `The profile has a ${Math.round(peak.pct)}% slope at km ${f1(peak.km)}, which looks like a data error.`);
  }

  const features = c.features.map((f, row): CheckedFeature => {
    const lengthF = f.to_km - f.from_km;
    const up = rise(p, f.from_km, Math.min(f.to_km, len));
    const pct = up === undefined ? undefined : up / lengthF / 10;
    if (f.to_km > len + 0.1) say("wrong", `${f.name} ends at km ${f1(f.to_km)}, after the end of the route.`, row);
    else if (f.type === "climb" && pct !== undefined && pct < 0.5) {
      say("wrong", `${f.name}: the road between km ${f1(f.from_km)} and ${f1(f.to_km)} averages ${f1(pct)}%, which is not a climb.`, row);
    }
    return {
      name: f.name,
      kind: f.type,
      km: f.from_km,
      lengthKm: lengthF,
      gradientPct: pct,
      evidence: pct === undefined ? "none" : "profile",
    };
  });

  for (const s of c.surfaces ?? []) {
    if (s.to_km > len + 0.1) say("wrong", `The ${s.type} section ends at km ${f1(s.to_km)}, after the end of the route.`);
  }
  for (const line of c.story?.lines ?? []) {
    const quote = `"${line.text.length > 50 ? `${line.text.slice(0, 50)}…` : line.text}"`;
    if (line.at_km !== undefined && heightAt(p, line.at_km) === undefined) {
      say("wrong", `The story line ${quote} is at km ${f1(line.at_km)}, which is not on the route.`);
    }
    if (/\d\s*(w|watts?)\b/i.test(line.text)) {
      say("wrong", `The story line ${quote} names a power. Watts depend on the rider.`);
    }
  }

  return {
    distanceKm: c.distance_km,
    elevationM: official?.elevation_m ?? Math.round(climbedM(p)),
    profile: p,
    profileStartKm: 0,
    profileSource: c.source,
    features,
    findings,
  };
}
