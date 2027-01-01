import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getRawBlueprint } from "@wattlap/core";
import { factCheck, parseCourse, parseCourseFile, profileFromGpx } from "../src/index.js";
import type { FactCheck, RaceCourse, SourcedFeature, ZwiftCourse } from "../src/index.js";

const file = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
const oldAmstel = (): RaceCourse => JSON.parse(file("references/blueprints/amstel-gold-race-2024.json"));
const realAmstel = (): RaceCourse => structuredClone(getRawBlueprint("amstel-gold-race")!);

function check(json: unknown): FactCheck {
  const parsed = parseCourse(json);
  if (!parsed.ok) throw new Error(parsed.errors.join("\n"));
  return factCheck(parsed.file);
}
const wrong = (r: FactCheck) => r.findings.filter((f) => f.level === "wrong");
const hillsOf = (race: RaceCourse) =>
  race.sectors.flatMap((s) => s.features ?? []).filter((f) => f.feature_type.includes("climb"));

/** The published climbs of the 2024 race */
const amstelSource = (): SourcedFeature[] =>
  hillsOf(realAmstel()).map((f) => ({
    name: f.name,
    km: f.km_in_race!,
    length_km: f.length_km,
    gradient_pct: f.gradient_avg_pct,
    source: "https://example.org/route",
  }));

/** Road with the real climbs, falling back to 100 m between them */
function amstelProfile(neutralKm = 0) {
  const hills = hillsOf(realAmstel());
  const altitude_m: number[] = [];
  let h = 100;
  for (let m = 0; m <= (253.6 + neutralKm) * 1000; m += 50) {
    const km = m / 1000 - neutralKm;
    const on = hills.find((f) => km > f.km_in_race! && km <= f.km_in_race! + f.length_km!);
    h = on ? h + on.gradient_avg_pct! / 2 : Math.max(100, h - 2.5);
    altitude_m.push(h + Math.sin(m / 400));
  }
  return { step_m: 50, altitude_m, source: { kind: "gpx" } };
}

const zwift = (): ZwiftCourse => ({
  course_type: "zwift_route",
  format_version: "1.0",
  id: "test-hill",
  name: "Test Hill",
  world: "watopia",
  distance_km: 10,
  is_lap: true,
  official: { distance_km: 10, elevation_m: 200, lead_in_km: 1.2 },
  // up from km 2 to 6, down from 6 to 10
  profile: {
    step_m: 100,
    altitude_m: Array.from({ length: 101 }, (_, i) =>
      i < 20 ? 10 : i <= 60 ? 10 + (i - 20) * 5 : 210 - (i - 60) * 5),
  },
  features: [{ id: "f1", type: "climb", name: "The Hill", from_km: 2, to_km: 6 }],
  story: { premise: "Two rivals.", lines: [{ feature_id: "f1", before_km: 0.5, text: "Hill ahead." }] },
  source: { kind: "zwift-data" },
});

describe("real race", () => {
  it("finds the misplaced climbs of the old Amstel file from a published list", () => {
    const race = oldAmstel();
    race.measured = { features: amstelSource() };
    const texts = wrong(check(race)).map((f) => f.text).join("\n");
    for (const hill of ["Kruisberg", "Eyserbosweg", "Keutenberg", "Fromberg"]) {
      expect(texts).toMatch(new RegExp(`${hill} is at km`));
    }
  });

  it("finds them from a height profile too, and accepts the corrected race", () => {
    const bad = oldAmstel();
    bad.measured = { profile: amstelProfile() };
    expect(wrong(check(bad)).length).toBeGreaterThanOrEqual(8);

    const good = realAmstel();
    good.measured = { profile: amstelProfile(), features: amstelSource() };
    const result = check(good);
    expect(wrong(result)).toEqual([]);
    const hills = result.features.filter((f) => f.kind.includes("climb"));
    expect(hills.every((f) => f.evidence === "profile")).toBe(true);
  });

  it("allows for a neutral start in the profile", () => {
    const race = realAmstel();
    race.measured = { profile: amstelProfile(8) };
    const result = check(race);
    expect(result.profileStartKm).toBeCloseTo(8, 0);
    expect(wrong(result)).toEqual([]);
  });

  it("says when nothing was compared", () => {
    expect(check(oldAmstel()).features.every((f) => f.evidence === "none")).toBe(true);
  });

  it("flags impossible claims without any measured data", () => {
    const race = realAmstel();
    race.sectors.at(-1)!.features![0]!.km_in_race = 300;
    race.winner_time_min = 120;
    const texts = wrong(check(race)).map((f) => f.text).join("\n");
    expect(texts).toMatch(/after the finish/);
    expect(texts).toMatch(/126.8 km\/h/);
  });

  it("accepts the built-in races", () => {
    for (const id of ["tour-of-flanders", "strade-bianche", "paris-roubaix", "amstel-gold-race"]) {
      expect(wrong(check(getRawBlueprint(id)))).toEqual([]);
    }
  });
});

describe("Zwift route", () => {
  it("accepts a correct route", () => {
    const result = check(zwift());
    expect(result.findings).toEqual([]);
    expect(result.features[0]!.gradientPct).toBeCloseTo(5, 1);
  });

  it("recognises a profile that still contains the lead-in", () => {
    const c = zwift();
    c.profile.altitude_m.unshift(...Array(12).fill(10));
    expect(wrong(check(c)).map((f) => f.text).join()).toMatch(/still contains the lead-in/);
  });

  it("flags a climb on a descent, an open lap, and watts in the story", () => {
    const c = zwift();
    c.features[0] = { ...c.features[0]!, from_km: 6, to_km: 9 };
    c.profile.altitude_m[100] = 60;
    c.story!.lines.push({ at_km: 3, text: "Hold 300 watts here." }, { at_km: 14, text: "Finish!" });
    const texts = wrong(check(c)).map((f) => f.text).join("\n");
    expect(texts).toMatch(/not a climb/);
    expect(texts).toMatch(/calls this a lap/);
    expect(texts).toMatch(/names a power/);
    expect(texts).toMatch(/not on the route/);
  });
});

describe("format", () => {
  it("rejects files that are not courses, with a reason", () => {
    for (const text of ["{", "[]", "{}", '{"course_type":"moon"}', '{"course_type":"zwift_route"}', '{"race_name":"x","winner_time_min":1,"sectors":[{"id":1,"climbs":[{}]}]}']) {
      const r = parseCourseFile(text);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.length).toBeGreaterThan(0);
    }
  });

  it("rejects a story line about a feature that does not exist", () => {
    const c = zwift();
    c.story!.lines[0]!.feature_id = "f9";
    expect(parseCourse(c)).toMatchObject({ ok: false });
  });

  it("does not change its input", () => {
    const race = oldAmstel();
    const before = JSON.stringify(race);
    parseCourse(race);
    expect(JSON.stringify(race)).toBe(before);
  });
});

describe("GPX", () => {
  const gpx = (points: string) => `<?xml version="1.0"?><gpx><trk><trkseg>${points}</trkseg></trk></gpx>`;

  it("becomes heights at even steps", () => {
    // 0.001 degree of latitude is 111.2 m
    const points = Array.from({ length: 21 }, (_, i) =>
      `<trkpt lon="5.8" lat="${50 + i / 1000}"><ele>${i * 5}</ele><time>x</time></trkpt>`);
    const p = profileFromGpx(gpx(points.join("\n")));
    expect(p.altitude_m.length).toBe(45);
    expect(p.altitude_m[20]!).toBeCloseTo((1000 / 111.195) * 5, 0);
  });

  it("explains a file without heights", () => {
    const points = '<trkpt lat="50" lon="5"/>'.repeat(20);
    expect(() => profileFromGpx(gpx(points))).toThrow(/no track with heights/);
  });
});

describe("radio", () => {
  const withRadio = (radio: unknown) => parseCourse({ ...realAmstel(), radio });

  it("keeps recordings and other ways to say a text", () => {
    const radio = { other_ways: { "Easy now.": ["Calm now."] }, clips: { director: { "Easy now.": "SUQz" }, commentator: {} } };
    const parsed = withRadio(radio);
    expect(parsed.ok && parsed.file.course.radio).toEqual(radio);
  });

  it("refuses what is no recording", () => {
    for (const radio of ["x", { clips: [] }, { clips: { director: { a: "https://example.org/a.mp3" } } }, { clips: { director: { a: "" } } }, { other_ways: { a: "b" } }])
      expect(withRadio(radio).ok, JSON.stringify(radio)).toBe(false);
  });
});
