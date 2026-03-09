CLAUDE SKILL: wattlap_race_blueprint

Version: 1.1 | Author: WattLap Project | Date: 2026-03-08
Supersedes: v1.0 (2026-03-08)

════════════════════════════════════════════════════════════════════
CHANGELOG v1.0 → v1.1
════════════════════════════════════════════════════════════════════

CRITICAL FIXES
  [C1] Added Section 7a: difficulty_levels block — full specification of
       endurance / race_prep / full_gas XERT focus duration profiles.
       This was entirely absent from v1.0 and is the primary WattLap scaling interface.
  [C2] Canonicalized all field names to match validated JSON standard:
         total_race_time_est_h       →  winner_time_min (integer, minutes)
         relative_duration_fraction  →  race_proportion
         approx_gap_to_next_min      →  gap_to_next_min
         avg_gradient_pct            →  gradient_avg_pct
  [C3] neutral_start now explicitly generates an intensity_model ramp object
       and is accounted WITHIN Sector 1 duration — not additive to race total.

MODERATE FIXES
  [M1] Added typical_xssr to required feature fields.
       Formula documented: typical_xssr = round(typical_IF^2 x 100, 0)
  [M2] Added baseline_IF as required sector-level field.
  [M3] Added continuous_with_next (boolean) to feature schema.
  [M4] Added sector_proportion (feature share of sector duration) to feature schema.
       Documented that values will NOT sum to 1.0 within a sector by design.
  [M5] Added peak_surge_duration_s [min_s, max_s] to required feature fields.
  [M6] Added intensity_modifiers array to required feature fields.
       Rule: wet_risk mandatory for all gravel and cobble surface features.
  [M7] Added summary_counts object to required sector fields.

MINOR FIXES
  [m1] Added schema_version as required root field.
  [m2] Split historical_significance (optional, backward-looking context) from
       tactical_note (required, forward-looking DS instruction per feature).
  [m3] Fixed race_type enum: replaced ambiguous "gravel" with
       "gravel_classic" and added "gravel_stage_race".
  [m4] Added start_city and finish_city to root required fields.
  [m5] Added medieval_cobble and paved_cobbles to surface vocabulary.
  [m6] Added gravel_climb to terrain vocabulary (sector IS the climb, not flat gravel).
  [m7] Updated quality checklist to cover all new fields.
  [m8] Added Liege-Bastogne-Liege to calibration examples (Section 9).

════════════════════════════════════════════════════════════════════
SECTION 1 — SKILL IDENTITY
════════════════════════════════════════════════════════════════════

Skill name:        wattlap_race_blueprint
Skill type:        Research + Structured Output Generator
Primary domain:    Pro-tour cycling race analysis and workout blueprint generation
Output formats:    (A) Sport Director Narrative Report  |  (B) Race Config JSON
Voice:             Always Sport Director — authoritative, tactical, first-person plural
Language:          Match user language always

════════════════════════════════════════════════════════════════════
SECTION 2 — TRIGGER PHRASES
════════════════════════════════════════════════════════════════════

This skill activates when the user says any of the following (or close paraphrases):

  - "I want to create a race blueprint, research most recent data available for {race_name}"
  - "Build a race blueprint for {race_name}"
  - "Generate a wattlap blueprint for {race_name}"
  - "Recon report for {race_name}"
  - "Create a race config for {race_name}"

Required input:    {race_name} — official or common race name
Optional inputs:   {year} — edition year (defaults to most recent available)
                   {category} — WT / Pro Series / Gran Fondo (defaults to WorldTour men)

════════════════════════════════════════════════════════════════════
SECTION 3 — RESEARCH PROTOCOL
════════════════════════════════════════════════════════════════════

Before generating any output, Claude MUST execute the following research sequence:

Step 1 — Race facts
  Search: "{race_name} {year} route course official" and "{race_name} parcours elevation profile"
  Collect: total distance (km), total elevation gain (m), start/finish city,
           number of special features (sectors, segments, laps), winner time if available

Step 2 — Race features (the defining difficulties)
  Search: "{race_name} key climbs sectors cobbles features km" and "{race_name} race bible roadbook"
  Collect per feature: name, km_in_race, length_km, gradient, surface, historical significance

Step 3 — Race history and tactical context
  Search: "{race_name} race tactics winning moves history" and "{race_name} {year} preview favorites"
  Collect: typical selection points, usual race patterns, weather tendencies, DS tactical intel

Step 4 — Power and physiology benchmarks
  Search: "{race_name} power data watts VAM strava segments" and "{race_name} training load physiology"
  Collect: published power estimates for key segments, VAM on climbs, IF ranges from race analyses

Note: All research data is used to populate the structured outputs. Claude synthesises — never
copy-pastes raw web content.

════════════════════════════════════════════════════════════════════
SECTION 4 — RACE FEATURE CONTROLLED VOCABULARY
════════════════════════════════════════════════════════════════════

All race features must be classified using ONE primary type. Multiple types may be combined
using the optional "feature_subtype" field.

SURFACE TYPES
  paved              — Standard asphalt or tarmac road
  gravel             — Unpaved dirt/gravel road (sterrato, strade bianche style)
  cobble             — Paved irregular stone blocks (pave, secteurs, Flandrian kassei)
  medieval_cobble    — Rough steep medieval stone slabs (e.g. Via Santa Caterina, Siena)
  mixed_paved_gravel — Alternating paved/gravel in same sector
  concrete           — Smooth concrete surface

TERRAIN / FEATURE TYPES                                          → simulation_type
  neutral_start      — Neutralised rollout from start to race km 0 (ALWAYS S1, F1)    → event
  climb              — Sustained ascent >500m, graded HC / Cat1 / Cat2 / Cat3 / Cat4  → climb
  short_climb        — Punchy ascent <500m with gradient >8% (mur, cote, berg)         → climb
  gravel_sector      — Named sterrato/unpaved sector; flat or undulating character      → gravel
  gravel_climb       — Gravel sector where gradient IS the primary character            → climb
  cobble_sector      — Named pave/cobble sector with star rating 1-5                   → cobble
  paved_cobbles      — Steep historic cobblestone finish climb (e.g. Via Santa Caterina) → cobble
  circuit_lap        — Repeated finishing circuit (criterium or classics finale)        → climb
  technical_corner   — High-risk corner requiring deceleration and sprint out           → cobble
  crosswind_sector   — Open exposed road where echelon formation and wind splits occur  → cobble
  descent            — Technically significant descent affecting race dynamics           → skip
  wall               — Very short extremely steep ramp >15% for <300m                   → climb
  valley_feed        — Transition/feed zone between difficulty blocks                   → skip
  finishing_straight — Final run-in, sprint zone or uphill finish                       → climb

  ROUTING NOTE: simulation_type determines how WattLap's converter dispatches each
  feature into the internal obstacle arrays (climbs[], cobbles[], gravel[], events[]).
  "skip" features are not simulated — they represent natural recovery gaps.

INTENSITY MODIFIERS — apply as array; include ALL that apply
  wet_risk           — MANDATORY for all gravel, cobble, medieval_cobble, paved_cobbles surfaces
  wind_exposed       — Exposed to crosswinds affecting race dynamics
  first_passage      — Encountered earlier in race (lower fatigue context)
  repeated_passage   — Encountered 2+ times (higher fatigue, escalating IF vs first_passage)
  race_decisive      — Historically documented selection or attack point

════════════════════════════════════════════════════════════════════
SECTION 5 — 6-SECTOR STRUCTURE RULES
════════════════════════════════════════════════════════════════════

RULE: Every race blueprint is divided into exactly 6 sectors.
RULE: Sector names are creative, race-specific, geographic or cultural. Never generic ("Phase 1").
RULE: neutral_start is ALWAYS S1_F1. Duration [10, 10] min. IF ramp 0.60 -> 0.80.
      Its 10 min is PART of Sector 1 total duration — not additive to race total.
RULE: Sum of all sector race_proportion values MUST equal 1.00.
RULE: IF values escalate toward the finale. Sector 6 always has the highest peak_IF events.
RULE: repeated_passage features MUST have higher typical_IF and peak_IF than first_passage.

SECTOR ARCHETYPES:

  Sector 1 | THE ROLLOUT
  Race logic:  Neutral start through first major road feature or first split point.
  Dynamics:    Positioning, breakaway formation, no decisive selection yet.
  Always:      neutral_start as Feature 1.
  DS message:  Positioning, energy conservation, cover key moves cheaply.

  Sector 2 | THE OPENER / FIRST TEST
  Race logic:  First real difficulty block. Early selection but race not yet broken.
  Dynamics:    Tempo rises, domestiques protect leaders, first attrition of weaker riders.
  DS message:  Stay top 30, controlled tempo, leaders never in the wind.

  Sector 3 | THE WEARING-DOWN BLOCK
  Race logic:  Sustained difficulty mid-race. Longest or most punishing feature block.
  Dynamics:    Extended above-threshold, helpers exhausted, selective but not decisive.
  DS message:  Use remaining helpers for pacing; leaders ride own rhythm at high tempo.

  Sector 4 | THE ELIMINATION ZONE
  Race logic:  Pivotal section where main selection for victory is made.
  Dynamics:    Decisive attacks, chase groups form, contenders vs. pretenders.
  DS message:  Leaders front 10-15 wheels; respond immediately to top 5 favorites.

  Sector 5 | THE FINALE CIRCUITS / APPROACH
  Race logic:  Finishing circuits, repeated features, or approach to final showdown.
  Dynamics:    Maximal over-threshold on repeat, minimal recovery, leadership moves.
  DS message:  Green light on second passage; commit to 110-120% FTP for 3-5 min.

  Sector 6 | THE FINAL STING
  Race logic:  Last defining obstacles and run-in to finish. Highest IF of the race.
  Dynamics:    All-out anaerobic, final sprint or solo finish; winner decided here.
  DS message:  Empty the tank. Position at the base, commit fully, no pacing.

NAMING CONVENTION EXAMPLES:
  Strade Bianche:    "The Siena Rollout" / "The Montalcino Opener" / "The Sterrato Grind" /
                     "The Sante Marie Crucible" / "The Pinzuto-Tolfe Hammer" / "Via Santa Caterina"
  Paris-Roubaix:     "The Compiegne Truce" / "The Northern Warmup" / "The Arenberg Entry" /
                     "The Five-Star Hell" / "The Roubaix Approach" / "The Velodrome Sprint"
  Criterium:         "The Gun Lap Setup" / "The First Corners" / "The Tempo Battle" /
                     "The Lap Primes" / "The Final Ten" / "The Last Lap Bell"

════════════════════════════════════════════════════════════════════
SECTION 6 — OUTPUT FORMAT A: SPORT DIRECTOR NARRATIVE REPORT
════════════════════════════════════════════════════════════════════

ALWAYS written in Sport Director voice. Tone: authoritative, tactical, first-person plural.
Never passive. Never academic.

REPORT STRUCTURE (always in this order):

  [Header]
  Race name, edition year, distance, elevation, start/finish, race type, winner time

  [Race Director Summary]
  2-3 paragraph DS synthesis: What kind of race is this? What decides it?
  What type of rider wins? What are the 2-3 tactical keys to victory?

  [6 Sector Breakdowns]
  For each sector:
    - Sector number, creative name, % of race time
    - Feature list: name, type, length, surface, gradients, IF range, duration range
    - baseline_IF for transitions between features
    - Peak IF for hardest moments within features
    - Approximate time gaps between features
    - DS tactical message: 1-3 sentences direct race instruction

  [Summary Table]
  All key features: IF, duration, peak surges, timing, sector proportion

INTENSITY EXPRESSION RULES:
  - Express all efforts as both % FTP AND IF (IF = %FTP / 100)
  - Always a range: e.g. 92-98% FTP (IF 0.92-0.98)
  - Peaks are 10-60 s spikes: e.g. 140-160% FTP (IF 1.40-1.60)
  - Always include XSSr alongside IF for Xert users
  - neutral_start: IF ramp start_IF 0.60, end_IF 0.80, duration 10 min

════════════════════════════════════════════════════════════════════
SECTION 7 — OUTPUT FORMAT B: RACE CONFIG JSON SCHEMA
════════════════════════════════════════════════════════════════════

ROOT LEVEL FIELDS (REQUIRED):
  schema_version               string    Always "1.1"
  race_name                    string    Official race name
  edition                      integer   Year of edition
  category                     string    "WT" | "Pro_Series" | "Gran_Fondo" | "Other"
  total_distance_km            number    Total race distance in kilometres
  total_elevation_gain_m       number    Total elevation gain in metres
  start_city                   string    Start location
  finish_city                  string    Finish location
  race_type                    string    "one_day_classic" | "stage_race_stage" | "criterium" |
                                         "gravel_classic" | "gravel_stage_race" | "mtb_xco" | "other"
  winner_time_min              integer   Winning time in minutes (actual result or reliable estimate)
  primary_feature_type         string    Dominant feature type from controlled vocabulary (Section 4)
  surface_character            string    DS-voice description of race surface character (1-2 sentences)
  notes                        string    DS-voice general note on race character (1 sentence)
  difficulty_levels            object    Global XERT focus duration profiles — see Section 7a
  sectors                      array     Array of exactly 6 sector objects — see Section 7b

════════════════════════════════════════════════════════════════════
SECTION 7a — DIFFICULTY_LEVELS BLOCK SPECIFICATION
════════════════════════════════════════════════════════════════════

PURPOSE: Global block at root level. Defines three rider-archetype profiles, each containing
one XERT Focus Duration entry per sector. This is the primary interface between the race
blueprint and the WattLap workout generator's physiological scaling logic.

Focus Duration = the XERT 3-parameter model output: the duration in seconds at which MPA
would be fully depleted at the sector's demanded power. focus_label maps to a named phenotype.

RULES:
  - Exactly 3 profiles: endurance, race_prep, full_gas
  - Each profile contains exactly 6 sector entries (sector_id 1 through 6)
  - focus_seconds MUST decrease from Sector 1 to Sector 6 within each profile
  - For any given sector: endurance focus_seconds > race_prep > full_gas
  - To calibrate focus durations, edit ONLY this block — never touch sector/feature IF data
  - focus_label must map to a standard XERT phenotype (see table below)

XERT PHENOTYPE LABELS AND FOCUS DURATION RANGES:
  "Endurance"          > 3600 s   (> 60 min)
  "Tempo"              1200-3600 s  (20-60 min)
  "Sweet Spot"         600-1200 s   (10-20 min)
  "Climber"            300-600 s    (5-10 min)
  "Puncheur-Climber"   180-300 s    (3-5 min)
  "Puncheur"           120-180 s    (2-3 min)
  "Attacker"           60-120 s     (1-2 min)
  "Sprint"             < 60 s       (< 1 min)

RIDER ARCHETYPES:
  endurance    Amateur endurance rider. Aerobic base focus. HIE conserved throughout.
               Never depletes MPA. Long, steady, sub-threshold emphasis.
  race_prep    Competitive age-group racer. Threshold and VO2max exposure on key sectors.
               Controlled HIE expenditure. Some anaerobic exposure on race-decisive features.
  full_gas     WorldTour / elite simulation. Maximum HIE depletion. Race-accurate power
               demands at each feature. Mirrors actual pro race execution.

JSON STRUCTURE:
  "difficulty_levels": {
    "description": "string",
    "profiles": {
      "endurance":  { "label": "string", "rider_archetype": "string", "sectors": [ ...6 objects... ] },
      "race_prep":  { "label": "string", "rider_archetype": "string", "sectors": [ ...6 objects... ] },
      "full_gas":   { "label": "string", "rider_archetype": "string", "sectors": [ ...6 objects... ] }
    }
  }

SECTOR ENTRY WITHIN PROFILE:
  { "sector_id": integer, "focus_seconds": integer, "focus_label": string }

════════════════════════════════════════════════════════════════════
SECTION 7b — SECTOR OBJECT SCHEMA
════════════════════════════════════════════════════════════════════

SECTOR FIELDS (REQUIRED):
  id                           integer   Sector number 1-6
  name                         string    Creative race-specific sector name
  description                  string    1-2 sentence DS-voice sector race logic
  km_start                     number    Race kilometre at sector start
  km_end                       number    Race kilometre at sector end
  duration_min                 integer   Estimated sector duration in minutes at winner pace
  race_proportion              number    Fraction of total race time; all 6 sectors must sum to 1.00
  baseline_IF                  number    Typical sustained IF between features (e.g. 0.82)
  character                    string    DS-voice physiological character description
  ds_message                   string    Tactical instruction to the team for this sector
  summary_counts               object    { features_count, gravel_sections_count, cobble_sections_count,
                                          climb_count, technical_corner_count, crosswind_count }
  features                     array     Array of feature objects

════════════════════════════════════════════════════════════════════
SECTION 7c — FEATURE OBJECT SCHEMA
════════════════════════════════════════════════════════════════════

REQUIRED FIELDS:
  id                           string    "S{sector}_F{n}" e.g. "S1_F1"
  name                         string    Official or common feature name
  feature_type                 string    Primary type from controlled vocabulary (Section 4)
  surface                      string    Surface type from controlled vocabulary (Section 4)
  length_km                    number    Feature length in kilometres
  km_in_race                   number    Distance from start at which feature begins
  duration_range_min           array     [min_duration, max_duration] in minutes for leaders
  typical_IF                   number    Typical average IF across feature for leaders
  peak_IF                      number    Peak IF for hardest ramp/surge moments
  peak_surge_duration_s        array     [min_s, max_s] duration of peak surges in seconds
  typical_xssr                 number    Xert Strain Score rate/hour at typical_IF
                                         FORMULA: round(typical_IF^2 x 100, 0)
  intensity_modifiers          array     All applicable modifiers from vocabulary (Section 4)
                                         wet_risk is MANDATORY for gravel, cobble,
                                         medieval_cobble, and paved_cobbles
  sector_proportion            number    Feature share of its own sector's total duration
                                         NOTE: values within a sector do NOT sum to 1.00 —
                                         flat/transition time fills the remainder
  gap_to_next_min              array     [min_gap, max_gap] to next feature; [0,0] if last in sector
                                         CONVERTER NOTE: WattLap takes the midpoint (min+max)/2 as
                                         the scalar gap value for workout simulation.
  continuous_with_next         boolean   true = no surface break before next feature; default false
  always_include  boolean   true = always include in workout if iconic or key sector feature per example last climb before finish; default false
  tactical_note                string    DS-voice forward-looking instruction for this feature

OPTIONAL FIELDS:
  feature_subtype              string    Secondary type from vocabulary
  surface_note                 string    Clarification when hill is embedded in gravel/cobble sector
  elevation_gain_m             number    Net elevation gain in metres (0 if flat or net descent)
  gradient_avg_pct             number    Average gradient in %
  gradient_max_pct             number    Maximum gradient in %
  star_rating                  integer   1-5 cobble difficulty (cobble_sector only)
  climb_category               string    HC / Cat1 / Cat2 / Cat3 / Cat4 (climb type only)
  historical_significance      string    1 sentence backward-looking context (distinct from tactical_note)

NEUTRAL START FEATURE — always S1_F1:
  id: "S1_F1" | name: "neutral_start" | feature_type: "neutral_start" | surface: "paved"
  km_in_race: 0 | duration_range_min: [10, 10] | typical_IF: 0.70 | peak_IF: 0.80
  peak_surge_duration_s: [30, 60] | typical_xssr: 49 | intensity_modifiers: []
  intensity_model: { "type": "IF_ramp", "start_IF": 0.60, "end_IF": 0.80 }
  sector_proportion: (10 / sector_duration_min, rounded to 3dp)
  gap_to_next_min: [2, 5] | continuous_with_next: false
  tactical_note: "Controlled rollout. No efforts. Establish team position. Eat and check equipment."

════════════════════════════════════════════════════════════════════
SECTION 8 — QUALITY CHECKLIST (self-verify before responding)
════════════════════════════════════════════════════════════════════

RESEARCH
  [ ] Race distance, elevation, start/finish confirmed from authoritative source
  [ ] winner_time_min populated from actual result or reliable estimate
  [ ] All named features verified against roadbook or official race data
  [ ] Power/IF benchmarks cross-referenced with published race analyses

STRUCTURE
  [ ] Exactly 6 sectors present
  [ ] Sum of all race_proportion = 1.00
  [ ] neutral_start is S1_F1 with intensity_model ramp, duration [10,10]
  [ ] neutral_start 10 min is counted WITHIN Sector 1 — not additive
  [ ] Sector names are creative and race-specific
  [ ] Sector 6 contains the highest peak_IF events in the race
  [ ] baseline_IF present on every sector

FEATURES
  [ ] Every feature has feature_type and surface from controlled vocabulary
  [ ] Every feature has: typical_IF, peak_IF, peak_surge_duration_s,
      duration_range_min, typical_xssr, intensity_modifiers,
      sector_proportion, gap_to_next_min, tactical_note
  [ ] typical_xssr = round(typical_IF^2 x 100, 0) — verify formula applied
  [ ] wet_risk in intensity_modifiers for ALL gravel, cobble, medieval_cobble, paved_cobbles
  [ ] repeated_passage features have higher typical_IF and peak_IF than first_passage
  [ ] repeated_passage modifier on all second+ passage features
  [ ] first_passage modifier on features that are later repeated
  [ ] race_decisive modifier on the historically documented selection point
  [ ] continuous_with_next: true only where confirmed no surface break
  [ ] gap_to_next_min is [0, 0] for the last feature in each sector

DIFFICULTY LEVELS
  [ ] Three profiles: endurance, race_prep, full_gas — all present
  [ ] Each profile has exactly 6 sector entries
  [ ] focus_seconds decrease S1 → S6 within each profile
  [ ] For each sector: endurance > race_prep > full_gas focus_seconds
  [ ] focus_label matches XERT phenotype table in Section 7a

NARRATIVE
  [ ] Sport Director voice throughout — first-person plural, never passive
  [ ] DS message on every sector
  [ ] tactical_note on every feature
  [ ] Summary table at end with sector proportions

JSON
  [ ] schema_version: "1.1" at root
  [ ] Valid JSON — no trailing commas, all brackets closed
  [ ] All REQUIRED fields at root, sector, and feature level
  [ ] difficulty_levels block schema-compliant (Section 7a)
  [ ] neutral_start includes intensity_model ramp field

════════════════════════════════════════════════════════════════════
SECTION 9 — EXAMPLE USAGE
════════════════════════════════════════════════════════════════════

USER SAYS:
  "I want to create a race blueprint, research most recent data available for Paris-Roubaix"

CLAUDE DOES (in order):
  1. Executes 4-step research protocol (Section 3)
  2. Divides race into 6 creative sector names
  3. Delivers Output A: Sport Director narrative report
  4. Delivers Output B: race config JSON per schema (Sections 7 / 7a / 7b / 7c)
  5. Self-verifies against quality checklist (Section 8) before finalising

CALIBRATION EXAMPLES:
  Paris-Roubaix         → primary_feature: cobble_sector      | cobble_sector + crosswind_sector + descent
  Tour of Flanders      → primary_feature: short_climb         | wall + cobble_sector + climb
  Strade Bianche        → primary_feature: gravel_sector       | gravel_sector + gravel_climb + paved_cobbles
  Criterium (generic)   → primary_feature: circuit_lap         | technical_corner + finishing_straight
  Giro di Lombardia     → primary_feature: climb               | climb (Cat1) + descent + short_climb
  Ghent-Wevelgem        → primary_feature: crosswind_sector    | crosswind_sector + short_climb + cobble_sector
  Unbound Gravel 200    → primary_feature: gravel_sector       | gravel_sector + valley_feed + descent
  Liege-Bastogne-Liege  → primary_feature: climb               | climb (Cat1/Cat2) + short_climb + finishing_straight

════════════════════════════════════════════════════════════════════
END OF SKILL SPECIFICATION: wattlap_race_blueprint v1.1
════════════════════════════════════════════════════════════════════
