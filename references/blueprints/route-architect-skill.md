---
name: "route-architect"
description: "Build a WattLap course file for a real bike race or a Zwift route from measured data and published sources. Use for a race blueprint, a race config, or adding a Zwift route to WattLap."
---

# Route architect

Makes one JSON file that WattLap imports with the upload button beside the course list. Two modes:

- **Real race**: a pro race, sportive or criterium. WattLap condenses it to the workout length the rider picks. A circuit whose lap takes under an hour is not condensed: WattLap repeats the lap until the workout time runs out.
- **Zwift route**: a full Zwift route, ridden at its real length.

If the request fits both ("Innsbruck"), ask which one. Otherwise start.

## Facts come from data, never from memory

You write the story, the tactics and the effort estimates. Everything a map could contradict comes from data you read in this conversation: distances, positions, lengths, gradients, surfaces, order of climbs, winner and winning time. A race file written from memory once put climbs more than 100 km from their real place and named the wrong winner, and nothing in the file showed it.

- If you can't find a figure, leave the optional field out, or leave that feature out. Tell the rider.
- Never fill `measured` with your own estimates. It is the evidence WattLap checks the file against, so an invented entry makes a wrong course look verified.
- When two sources disagree, prefer the organiser's roadbook, then a measured profile, then race databases. Mention the disagreement.

Route files are for the rider's own use. Don't put Zwift route data in a public repository.

---

# Mode 1: real race

## 1. Collect

Default to the latest edition that has been ridden, in the men's WorldTour race, unless the rider says otherwise.

1. Search for the official route or roadbook, a climb or sector list with km positions, and the result page. Open the pages. Search snippets are not enough.
2. Note: distance, total climbing, start and finish city, winning time, and for each climb or sector its km from the start, length, average and maximum gradient, and surface.
3. Look for a GPX of that edition. If the rider can give one, ask once, and carry on without it. With a GPX, run `gpx-profile.mjs` (at the end). It writes the height profile and lists the climbs it finds. Use those to confirm positions.
4. Check that km 0 means the same in every source. Some count from the neutral start, others from the real start. Convert all to one.

## 2. Choose the features

- 15 to 25 climbs or sectors for a hilly or cobbled classic. In short workouts WattLap drops features when a sector runs out of time, so leave out minor ones instead of listing everything.
- In a crowded sector the last feature is the one dropped. Put a decisive climb first in its sector by starting the sector there.
- Set `always_include: true` on the two to four features the race is known for.
- Keep features in race order.

## 3. Divide the race into 6 sectors

| Sector | Role |
| --- | --- |
| 1 | Rollout. Begins with the neutral start |
| 2 | First real difficulties |
| 3 | Wearing-down block, long efforts |
| 4 | Selection |
| 5 | Approach to the finale, repeated climbs |
| 6 | Last obstacles and finish, the highest `peak_IF` of the race |

Give each a name from the race's geography or culture, not "Phase 1". The `race_proportion` values add up to 1.00, and effort rises towards the finish. A repeated climb has a higher `typical_IF` and `peak_IF` than its earlier passage.

### Circuits: one lap of under an hour

Write the file for a single lap, not for the whole race. WattLap repeats it in whole laps, with every feature in every lap, and raises the effort from the first lap to the last. This replaces the 6 sectors above.

- `"is_lap": true` at the top level. Without it the file is condensed like any other race.
- `total_distance_km`, `total_elevation_gain_m` and `winner_time_min` are for one lap. Lap time = lap length ÷ the winner's average speed over the whole race. It must be under 60.
- One sector with `race_proportion` 1.00, km 0 at the finish line. Start with the neutral start: WattLap rides it once, before lap 1.
- List every real climb or sector of the lap, usually 1 to 6, in order and with its real length. End with the finish. All of them are ridden, so `always_include` is not needed.
- `gap_to_next_min` is the real riding time to the next feature. The last one runs to the first feature of the next lap. Features and gaps together should be close to the lap time.
- `typical_IF` and `peak_IF` describe a middle lap. Don't write one feature per passage.
- Optional radio lines per lap, usually 4: `"lap_messages": []` at the top level, and `"lap_notes": []` on a feature. The last text is kept for the last lap, the others are used in turn before it. Don't mention a lap number in them, because the number of laps depends on the workout length.
- `difficulty_levels` keeps 6 `focus_seconds` entries per profile, falling from 1 to 6. WattLap spreads them over the laps.

If the circuit is only the end of a longer race, write the whole race with 6 sectors instead.

## 4. Estimate the efforts

These are your estimates for the leaders, so say so to the rider.

- `duration_range_min`: from length and gradient. Riders climb at roughly 1400 to 2000 m of height per hour, faster only on walls under 2 minutes.
- `typical_IF`: about 0.85 to 0.95 for long or early climbs, 0.95 to 1.10 for short ones, up to 1.20 for a final wall or finish.
- `typical_xssr` = round(typical_IF² × 100).

## 5. File format (blueprint v1.1)

```json
{
  "course_type": "race",
  "schema_version": "1.1",
  "race_name": "", "edition": 2026, "category": "WT",
  "total_distance_km": 0, "total_elevation_gain_m": 0,
  "start_city": "", "finish_city": "",
  "race_type": "one_day_classic",
  "winner_time_min": 0,
  "primary_feature_type": "short_climb",
  "surface_character": "One or two sentences.",
  "notes": "One sentence.",
  "difficulty_levels": { "description": "", "profiles": {
    "endurance": { "label": "", "rider_archetype": "", "sectors": [ { "sector_id": 1, "focus_seconds": 3600, "focus_label": "Tempo" } ] },
    "race_prep": {}, "full_gas": {} } },
  "sectors": [ {
    "id": 1, "name": "", "description": "", "km_start": 0, "km_end": 0,
    "duration_min": 0, "race_proportion": 0.2, "baseline_IF": 0.75,
    "character": "", "ds_message": "",
    "summary_counts": { "features_count": 0, "climb_count": 0, "cobble_sections_count": 0, "gravel_sections_count": 0, "technical_corner_count": 0, "crosswind_count": 0 },
    "features": [ {
      "id": "S1_F2", "name": "", "feature_type": "climb", "surface": "paved",
      "km_in_race": 0, "length_km": 0, "gradient_avg_pct": 0, "gradient_max_pct": 0, "elevation_gain_m": 0,
      "duration_range_min": [3, 4], "typical_IF": 0.95, "peak_IF": 1.15, "peak_surge_duration_s": [10, 30],
      "typical_xssr": 90, "intensity_modifiers": [], "sector_proportion": 0.05,
      "gap_to_next_min": [5, 8], "continuous_with_next": false, "always_include": false,
      "tactical_note": "", "historical_significance": ""
    } ] } ],
  "measured": {
    "profile": { "step_m": 50, "altitude_m": [], "source": { "kind": "gpx", "note": "file name", "url": "" } },
    "features": [ { "name": "", "km": 0, "length_km": 0, "gradient_pct": 0, "source": "https://..." } ]
  }
}
```

**race_type**: one_day_classic, stage_race_stage, criterium, gravel_classic, gravel_stage_race, mtb_xco, other.

**feature_type**: climb (over 500 m), short_climb, wall (over 15%, under 300 m), gravel_sector, gravel_climb, cobble_sector, paved_cobbles (steep cobbled finish), circuit_lap, technical_corner, crosswind_sector, finishing_straight. `descent` and `valley_feed` are allowed, and WattLap treats them as recovery.

**surface**: paved, gravel, cobble, medieval_cobble, mixed_paved_gravel, concrete.

**intensity_modifiers**: wet_risk (always for gravel and cobbles), wind_exposed, first_passage, repeated_passage, race_decisive.

**Neutral start**, always the first feature of sector 1, and part of that sector's time:

```json
{ "id": "S1_F1", "name": "Neutral Start", "feature_type": "neutral_start", "surface": "paved", "km_in_race": 0, "length_km": 0,
  "duration_range_min": [10, 10], "typical_IF": 0.7, "peak_IF": 0.8, "peak_surge_duration_s": [30, 60], "typical_xssr": 49,
  "intensity_modifiers": [], "intensity_model": { "type": "IF_ramp", "start_IF": 0.6, "end_IF": 0.8 },
  "sector_proportion": 0.12, "gap_to_next_min": [2, 5], "continuous_with_next": false, "tactical_note": "Controlled rollout." }
```

**difficulty_levels**: three profiles, each with 6 sector entries. `focus_seconds` falls from sector 1 to 6, and for every sector endurance > race_prep > full_gas. Labels: Endurance over 3600 s, Tempo 1200 to 3600, Sweet Spot 600 to 1200, Climber 300 to 600, Puncheur-Climber 180 to 300, Puncheur 120 to 180, Attacker 60 to 120, Sprint under 60.

**measured.features**: one entry for every climb, sector and finish in the file, copied from the source you opened, with that page's address. Use exactly the same `name` as the feature, also for each passage ("Cauberg — 1st Passage"). Fill this list from the pages first, then write the sectors from it.

**measured.profile**: only from a GPX or other measured heights. Leave it out if you have none.

**Voice** for `ds_message` and `tactical_note`: a sport director on the team radio. Short, spoken, "we". Historical claims need a source too.

---

# Mode 2: Zwift route

1. Run `npm install zwift-data` in an empty folder, then `zwift-course.mjs` (at the end) with the route's name. It writes the profile, the named climbs and sprints, and Zwift's official figures, and prints them. If the name is unknown, it lists similar ones.
2. If the route has no height data, or its profile length differs from the official one, tell the rider that a GPX of one recorded ride of the route is needed. `gpx-profile.mjs` with a step of 10 gives the profile. Cut everything before the start line, because km 0 is the start line without the lead-in.
3. Write the story to `story.json` and run the script again with it as third argument.

```json
{ "premise": "Two or three sentences: who we are, who we race, what is at stake.",
  "lines": [ { "at_km": 1.2, "text": "" },
             { "feature_id": "f5", "before_km": 0.5, "text": "" } ] }
```

**The story is invented, the road is not.**

- A race that unfolds along the route: a breakaway, rivals, time gaps, a finale that fits the last kilometres. Rivals are invented and named by nationality or jersey. Never use a real rider's name.
- Write it as team radio: spoken, one or two short sentences, under 200 characters.
- 5 to 10 lines are enough for a route. WattLap fills the gaps with its own race messages. Place lines before climbs and sprints with `feature_id` and `before_km`.
- Look at the profile before you write "it goes up now". A line about a climb or a descent must sit where the road does that.
- Never mention watts, heart rate or the rider's level. WattLap works those out.
- If the route is a lap, tag lines that make sense only once: `"lap": "first"` (the default), `"last"` for the finale, `"every"` for neutral reminders.

Surfaces are optional. Add `"surfaces": [{ "from_km": 0, "to_km": 0, "type": "gravel" }]` only from a source that gives the positions. Types: dirt, gravel, cobbles, wood, brick, grass, snow.

---

# Before you hand over the file

Read the finished file back with code, not by eye, and check:

- Valid JSON, all numbers are numbers, no comments.
- Race: 6 sectors (1 for a lap), `race_proportion` adds up to 1.00, sector km ranges join up without gaps, every feature lies inside its sector and in order, nothing after the finish.
- Race: length × gradient × 10 is close to `elevation_gain_m`, and the climbs together are less than the race's total climbing.
- Race: distance ÷ winning time is a believable speed (usually 35 to 48 km/h for professionals).
- Race: every feature has a `measured.features` entry with the same name and a page you opened. List any without one.
- Zwift: profile length equals the official distance within 2%, and every story line is on the route.

Correct what fails by going back to the source. Don't adjust `measured` to agree with the file.

Then give the rider the JSON as a file named after the course (`liege-bastogne-liege-2026.json`, `three-step-sisters.json`), not pasted in the chat, with a short note:

- where the distances and climbs came from, with links
- what is your estimate
- what could not be checked

Tell them to press the upload button beside the course list in WattLap. It shows the course with every difference from the data before anything is saved.

---

# Scripts

Save each one next to your work and run it with Node 18 or later.

## zwift-course.mjs

```js
// node zwift-course.mjs "Route Name" out.json [story.json]   (needs: npm install zwift-data)
import { readFileSync, writeFileSync } from "node:fs";
import { routes, segments } from "zwift-data";
import { routes as tracks } from "zwift-data/streams";
// Tracks that wrongly start with the lead-in: km to cut off
const CUT = { lutscher: 10.569, "shisa-shakedown": 4.0, "lutscher-ccw": 8.647, "zwift-games-2024-epic": 1.748,
  "southern-coast-cruise": 2.662, macaron: 0.164, "2023-continental-qualifiers": 0.464 };
const [want = "", out, storyFile] = process.argv.slice(2);
const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
const cycling = routes.filter((r) => r.sports.includes("cycling"));
const r = cycling.find((x) => plain(x.name) === plain(want) || x.slug === want);
if (!r) {
  const near = cycling.filter((x) => plain(x.name).includes(plain(want))).map((x) => x.name);
  throw new Error(`No Zwift route "${want}". Similar: ${near.join(", ") || "none"}`);
}
const t = tracks[r.slug];
if (!t) throw new Error(`${r.name} has no height data. A recorded ride (GPX) is needed.`);
const cut = (CUT[r.slug] ?? 0) * 1000, STEP = 10;
const altitude_m = [];
for (let d = cut, j = 1; d <= t.distance.at(-1); d += STEP) {
  while (j < t.distance.length - 1 && t.distance[j] < d) j++;
  const a = t.distance[j - 1], b = t.distance[j], f = b > a ? (d - a) / (b - a) : 0;
  altitude_m.push(Math.round((t.altitude[j - 1] + (t.altitude[j] - t.altitude[j - 1]) * f) * 10) / 10);
}
const km = ((altitude_m.length - 1) * STEP) / 1000;
const features = r.segmentsOnRoute.flatMap((s, i) => {
  const seg = segments.find((x) => x.slug === s.segment);
  const from = Math.round(s.from * 1000 - cut) / 1000, to = Math.round(s.to * 1000 - cut) / 1000;
  if (!seg || seg.type === "segment" || from < 0 || to <= from || to > km + 0.1) return [];
  return [{ id: `f${i + 1}`, type: seg.type, name: seg.name, from_km: from, to_km: to }];
});
const course = {
  course_type: "zwift_route", format_version: "1.0", id: r.slug, name: r.name, world: r.world,
  distance_km: Math.round(km * 1000) / 1000, is_lap: r.lap,
  official: { distance_km: r.distance, elevation_m: r.elevation, lead_in_km: r.leadInDistance },
  profile: { step_m: STEP, altitude_m }, features,
  source: { kind: "zwift-data", note: "npm package zwift-data, for personal use", url: r.stravaSegmentUrl },
};
if (storyFile) {
  course.story = JSON.parse(readFileSync(storyFile, "utf8"));
  for (const l of course.story.lines) {
    if (l.feature_id ? !features.some((f) => f.id === l.feature_id) : !(l.at_km >= 0 && l.at_km <= km)) {
      throw new Error(`This line is not on the route: ${l.text}`);
    }
  }
}
writeFileSync(out, JSON.stringify(course));
console.log(`${r.name}, ${r.world}: ${km.toFixed(1)} km, ${r.elevation} m, ${r.lap ? "lap" : "one way"}`);
for (const f of features) {
  const h = (x) => altitude_m[Math.min(altitude_m.length - 1, Math.round((x * 1000) / STEP))];
  console.log(`${f.id} ${f.type} ${f.name}: km ${f.from_km} to ${f.to_km}, ${((h(f.to_km) - h(f.from_km)) / (f.to_km - f.from_km) / 10).toFixed(1)}%`);
}
```

## gpx-profile.mjs

```js
// node gpx-profile.mjs course.gpx profile.json [stepMetres=50]
import { readFileSync, writeFileSync } from "node:fs";
const [gpx, out, step = "50"] = process.argv.slice(2), STEP = Number(step), rad = Math.PI / 180;
const pts = [...readFileSync(gpx, "utf8").matchAll(/<(trkpt|rtept)\b([^>]*)>([\s\S]*?)<\/\1>/g)].map(([, , a, b]) => ({
  lat: +/\blat\s*=\s*["']([^"']+)/.exec(a)?.[1], lon: +/\blon\s*=\s*["']([^"']+)/.exec(a)?.[1],
  ele: +/<ele>\s*([^<\s]+)/.exec(b)?.[1] })).filter((p) => Number.isFinite(p.lat + p.lon + p.ele));
if (pts.length < 10) throw new Error("No track with heights in this file");
const dist = [0];
for (let i = 1; i < pts.length; i++) {
  const a = pts[i - 1], b = pts[i];
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  dist.push(dist[i - 1] + 12742000 * Math.asin(Math.sqrt(h)));
}
const alt = [];
for (let d = 0, j = 1; d <= dist.at(-1); d += STEP) {
  while (j < dist.length - 1 && dist[j] < d) j++;
  const w = dist[j] - dist[j - 1], f = w > 0 ? (d - dist[j - 1]) / w : 0;
  alt.push(Math.round((pts[j - 1].ele + (pts[j].ele - pts[j - 1].ele) * f) * 10) / 10);
}
writeFileSync(out, JSON.stringify({ step_m: STEP, altitude_m: alt, source: { kind: "gpx", note: gpx.split(/[\\/]/).at(-1) } }));
console.log(`${(((alt.length - 1) * STEP) / 1000).toFixed(1)} km`);
// Climbs: stretches that beat a 2% road by at least 12 m
(function find(a, b) {
  let best = 0, bs = 0, be = 0, s = a, sum = 0;
  for (let i = a; i < b; i++) {
    sum += alt[i + 1] - alt[i] - 0.02 * STEP;
    if (sum <= 0) { sum = 0; s = i + 1; } else if (sum > best) { best = sum; bs = s; be = i + 1; }
  }
  if (best < 12) return;
  find(a, bs);
  const len = (be - bs) * STEP;
  console.log(`climb at km ${((bs * STEP) / 1000).toFixed(1)}: ${(len / 1000).toFixed(1)} km at ${(((alt[be] - alt[bs]) / len) * 100).toFixed(1)}%`);
  find(be, b);
})(0, alt.length - 1);
```
