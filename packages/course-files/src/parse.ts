/** Reads an uploaded file and checks its format. The facts are checked in fact-check. */
import { normalizeRawBlueprint, validateRawBlueprint } from "@wattlap/core";
import type { CourseFile, HeightProfile, RaceCourse, ZwiftCourse } from "./types.js";

export type ParseResult = { ok: true; file: CourseFile } | { ok: false; errors: string[] };

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const isTextList = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.every(isText);

export function parseCourseFile(text: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["This is not a course file: it isn't valid JSON."] };
  }
  return parseCourse(json);
}

/** Does not change `json`. */
export function parseCourse(json: unknown): ParseResult {
  if (!isObject(json)) return { ok: false, errors: ["This is not a course file."] };
  const copy = structuredClone(json);
  return copy.course_type === "zwift_route" ? parseZwift(copy) : parseRace(copy);
}

function parseRace(json: Record<string, unknown>): ParseResult {
  const errors: string[] = [];
  if (json.course_type !== undefined && json.course_type !== "race") {
    return { ok: false, errors: [`Unknown course_type "${String(json.course_type)}".`] };
  }
  try {
    const raw = normalizeRawBlueprint(json);
    errors.push(...validateRawBlueprint(raw).errors);
  } catch {
    // The core validator assumes some fields exist
    errors.push("The race file is missing required parts.");
  }
  if (json.is_lap !== undefined && typeof json.is_lap !== "boolean") errors.push("is_lap must be true or false");
  if (json.lap_messages !== undefined && !isTextList(json.lap_messages)) errors.push("lap_messages must be a list of texts");
  for (const s of Array.isArray(json.sectors) ? json.sectors : []) {
    for (const f of isObject(s) && Array.isArray(s.features) ? s.features : []) {
      if (isObject(f) && f.lap_notes !== undefined && !isTextList(f.lap_notes)) errors.push(`${String(f.name)}: lap_notes must be a list of texts`);
    }
  }
  const { measured } = json;
  if (measured !== undefined) {
    if (!isObject(measured)) errors.push("measured must be an object");
    else {
      if (measured.profile !== undefined) {
        checkProfile(measured.profile, "measured.profile", errors);
        if (isObject(measured.profile) && !isObject(measured.profile.source)) {
          errors.push("measured.profile.source is required");
        }
      }
      if (measured.features !== undefined) {
        if (!Array.isArray(measured.features)) errors.push("measured.features must be a list");
        else
          measured.features.forEach((f, i) => {
            if (!isObject(f) || !isText(f.name) || !isNumber(f.km) || !isText(f.source)) {
              errors.push(`measured.features[${i}] needs name, km and source`);
            }
          });
      }
    }
  }
  checkRadio(json.radio, errors);
  if (errors.length > 0) return { ok: false, errors };
  const course = json as unknown as RaceCourse;
  return { ok: true, file: { type: "race", name: course.race_name.trim(), course } };
}

function parseZwift(json: Record<string, unknown>): ParseResult {
  const errors: string[] = [];
  for (const key of ["id", "name", "world"]) {
    if (!isText(json[key])) errors.push(`${key} is required`);
  }
  if (!isText(json.format_version) || !json.format_version.startsWith("1.")) {
    errors.push('format_version must be "1.0"');
  }
  if (!isNumber(json.distance_km) || json.distance_km <= 0) errors.push("distance_km must be a positive number");
  if (typeof json.is_lap !== "boolean") errors.push("is_lap must be true or false");
  if (!isObject(json.source) || !isText(json.source.kind)) errors.push("source.kind is required");
  if (json.official !== undefined && (!isObject(json.official) || !isNumber(json.official.distance_km))) {
    errors.push("official.distance_km must be a number");
  }
  checkProfile(json.profile, "profile", errors);

  const ids = new Set<string>();
  if (!Array.isArray(json.features)) errors.push("features must be a list");
  else
    json.features.forEach((f, i) => {
      const at = `features[${i}]`;
      if (!isObject(f) || !isText(f.id) || !isText(f.name)) return errors.push(`${at} needs id and name`);
      if (ids.has(f.id)) errors.push(`${at}: id "${f.id}" is used twice`);
      ids.add(f.id);
      if (f.type !== "climb" && f.type !== "sprint") errors.push(`${at}: type must be climb or sprint`);
      checkStretch(f, at, errors);
    });

  if (json.surfaces !== undefined) {
    if (!Array.isArray(json.surfaces)) errors.push("surfaces must be a list");
    else
      json.surfaces.forEach((s, i) => {
        if (!isObject(s) || !isText(s.type)) errors.push(`surfaces[${i}] needs a type`);
        else checkStretch(s, `surfaces[${i}]`, errors);
      });
  }

  if (json.story !== undefined) {
    if (!isObject(json.story) || !isText(json.story.premise) || !Array.isArray(json.story.lines)) {
      errors.push("story needs a premise and lines");
    } else
      json.story.lines.forEach((l, i) => {
        const at = `story.lines[${i}]`;
        if (!isObject(l) || !isText(l.text)) return errors.push(`${at} needs text`);
        if (!isNumber(l.at_km) && !isText(l.feature_id)) errors.push(`${at} needs at_km or feature_id`);
        if (isText(l.feature_id) && !ids.has(l.feature_id)) errors.push(`${at}: no feature "${l.feature_id}"`);
        if (l.before_km !== undefined && (!isNumber(l.before_km) || l.before_km < 0)) {
          errors.push(`${at}: before_km must be 0 or more`);
        }
        if (l.lap !== undefined && !["first", "last", "every"].includes(String(l.lap))) {
          errors.push(`${at}: lap must be first, last or every`);
        }
      });
  }
  checkRadio(json.radio, errors);
  if (errors.length > 0) return { ok: false, errors };
  const course = json as unknown as ZwiftCourse;
  return { ok: true, file: { type: "zwift_route", name: course.name.trim(), course } };
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function checkRadio(radio: unknown, errors: string[]): void {
  if (radio === undefined) return;
  if (!isObject(radio)) return void errors.push("radio must be an object");
  const { other_ways: ways, clips } = radio;
  if (ways !== undefined && !(isObject(ways) && Object.values(ways).every(isTextList))) {
    errors.push("radio.other_ways must give a list of texts for each text");
  }
  if (clips === undefined) return;
  if (!isObject(clips)) return void errors.push("radio.clips must be an object");
  for (const voice of ["director", "commentator"]) {
    const list = clips[voice];
    if (list === undefined) continue;
    if (!isObject(list) || !Object.values(list).every((c) => isText(c) && BASE64.test(c))) {
      errors.push(`radio.clips.${voice} must hold one base64 MP3 for each sentence`);
    }
  }
}

function checkStretch(v: Record<string, unknown>, at: string, errors: string[]): void {
  if (!isNumber(v.from_km) || !isNumber(v.to_km) || v.from_km < 0 || v.to_km <= v.from_km) {
    errors.push(`${at}: from_km and to_km must be numbers, with to_km after from_km`);
  }
}

function checkProfile(v: unknown, at: string, errors: string[]): v is HeightProfile {
  if (!isObject(v) || !isNumber(v.step_m) || v.step_m < 5 || v.step_m > 200) {
    errors.push(`${at}.step_m must be 5 to 200 metres`);
    return false;
  }
  if (!Array.isArray(v.altitude_m) || v.altitude_m.length < 10 || !v.altitude_m.every(isNumber)) {
    errors.push(`${at}.altitude_m must be a list of at least 10 heights`);
    return false;
  }
  return true;
}
