/**
 * Works out which exported seconds belong to which course feature.
 *
 * The clock is the running length of the power profiles. The start/end
 * timestamps on timeline events are not used: they drift from the export.
 */
import { RACE_EVENT_LIBRARY } from "@wattlap/core";
import type { RawFeature } from "@wattlap/core";
import type {
  CourseFeature,
  CourseModelInput,
  CourseSectorSpan,
  FeatureKind,
  Surface,
} from "./types.js";

export type RaceEventDef = (typeof RACE_EVENT_LIBRARY)[number];

export interface RaceAction {
  atS: number;
  event: RaceEventDef;
}

export interface ResolvedCourse {
  /** Target power for every exported second */
  power: number[];
  sectors: CourseSectorSpan[];
  features: CourseFeature[];
  actions: RaceAction[];
  /** Names of course features in the race file that are not ridden */
  unriddenNames: string[];
}

const KIND_BY_FEATURE_TYPE: Record<string, FeatureKind> = {
  climb: "climb",
  short_climb: "climb",
  wall: "climb",
  gravel_climb: "climb",
  paved_cobbles: "climb",
  cobble_sector: "cobbles",
  gravel_sector: "gravel",
  crosswind_sector: "crosswind",
  finishing_straight: "finish",
};

const DEFAULT_CLIMB_GRADIENT_PCT = 5;

/** Same slug rule as the Architect (build-from-config.ts) */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function toSurface(value: string | undefined): Surface {
  if (!value) return "tarmac";
  if (value.includes("cobble")) return "cobbles";
  if (value.includes("gravel")) return "gravel";
  return "tarmac";
}

function titleCase(slug: string): string {
  return slug.replace(/_/g, " ").replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
}

/** Library event behind a gap-fill id ("attack_hard_01") or an injected id ("injected_3_attack_hard_01_2") */
function findRaceEvent(eventId: string): RaceEventDef | undefined {
  const id = eventId.replace(/^injected_\d+_/, "").replace(eventId.startsWith("injected_") ? /_\d+$/ : /$^/, "");
  return RACE_EVENT_LIBRARY.find((e) => e.id === id);
}

export function resolveFeatures(input: CourseModelInput): ResolvedCourse {
  const { timeline, skeleton, blueprint } = input;
  const power: number[] = [];
  const sectors: CourseSectorSpan[] = [];
  const features: CourseFeature[] = [];
  const actions: RaceAction[] = [];

  let sectorIdx = 0;
  let sectorStart = 0;
  const closeSector = (endS: number) => {
    const s = skeleton.sectors[sectorIdx];
    if (s) sectors.push({ id: s.sector_id, name: s.sector_name, startS: sectorStart, endS });
    sectorStart = endS;
  };

  for (const event of timeline.events) {
    const startS = power.length;
    if (event.event_type === "inter-sector-transition") {
      closeSector(startS);
      sectorIdx++;
    }
    for (const p of event.power_profile) power.push(p);
    const endS = power.length;
    if (endS === startS || !event.event_id) continue;

    const sector = skeleton.sectors[sectorIdx];
    const placed = sector?.course_events.find((c) => c.event_id === event.event_id);

    if (sector && placed && !placed.is_injected && placed.event_type !== "technical") {
      const raw = blueprint?.sectors
        .find((s) => s.id === sector.sector_id)
        ?.features?.find((f) => slugify(f.name) === placed.terrain_event_id);
      features.push(
        toFeature(`${sector.sector_id}:${placed.event_id}`, placed.terrain_event_id, placed.event_type, placed.surface, raw, startS, endS),
      );
      continue;
    }

    const raceEvent = findRaceEvent(event.event_id);
    if (raceEvent) actions.push({ atS: startS, event: raceEvent });
  }
  closeSector(power.length);

  const ridden = new Set(features.map((f) => slugify(f.name)));
  const unriddenNames = (blueprint?.sectors ?? [])
    .flatMap((s) => s.features ?? [])
    .filter((f) => f.feature_type !== "neutral_start" && !ridden.has(slugify(f.name)))
    .map((f) => f.name);

  return { power, sectors, features, actions, unriddenNames };
}

function toFeature(
  id: string,
  slug: string,
  timelineType: "climb" | "cobbles" | "gravel",
  timelineSurface: string | undefined,
  raw: RawFeature | undefined,
  startS: number,
  endS: number,
): CourseFeature {
  // The race file decides the kind: the engine carries finishing straights and
  // crosswind sectors under a terrain type, and they are not hills.
  const kind = (raw && KIND_BY_FEATURE_TYPE[raw.feature_type]) ?? timelineType;
  return {
    id,
    name: raw?.name ?? titleCase(slug),
    kind,
    startS,
    endS,
    surface: toSurface(raw?.surface ?? timelineSurface),
    avgGradientPct: raw?.gradient_avg_pct ?? (kind === "climb" ? DEFAULT_CLIMB_GRADIENT_PCT : 0),
    realKmStart: raw?.km_in_race,
    realLengthKm: raw?.length_km,
    note: raw?.tactical_note,
    history: raw?.historical_significance,
  };
}
