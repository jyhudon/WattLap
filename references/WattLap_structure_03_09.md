## WattLap Codebase Comprehensive Overview
Show less
### 1. Directory Structure
```
/Users/jyhud/WattLap/
├── packages/
│   └── core/
│       └── src/
│           ├── types/
│           │   ├── architect.ts      (RaceConfig, CourseSkeleton, DifficultyOverlay)
│           │   ├── optimizer.ts      (PowerTimeline, TimelineEvent, WorkoutDiagnostics)
│           │   ├── simulator.ts      (SimulatorState, StrainResult, WorkAllocation)
│           │   ├── fitness.ts        (FitnessSignature: PP, HIE, CP)
│           │   └── index.ts          (exports all types)
│           ├── architect/            (Stage 1: CourseSkeleton generation)
│           │   ├── index.ts
│           │   ├── build-skeleton.ts
│           │   ├── build-from-config.ts
│           │   ├── terrain-selector.ts
│           │   ├── intensity-hints.ts
│           │   ├── xss-targets.ts
│           │   ├── recovery-requirements.ts
│           │   └── ... (10 files total)
│           ├── optimizer/            (Stage 2: PowerTimeline generation)
│           │   ├── index.ts
│           │   ├── optimizer.ts      (Main entry: optimizeWorkout)
│           │   ├── types.ts          (OptState, PlacedEvent, TimelineFrame)
│           │   ├── sector-processor.ts
│           │   ├── event-library.ts  (RACE_EVENT_LIBRARY)
│           │   ├── event-selection.ts
│           │   ├── event-executor.ts
│           │   ├── smart-swap.ts
│           │   ├── recovery.ts
│           │   ├── simulate.ts
│           │   └── optimizer.test.ts
│           ├── physics/
│           │   ├── engine.ts         (simulateSecond, calculateStrain, calculateWorkAllocation)
│           │   ├── constants.ts      (K_STRAIN_DAMPING = 0.26, TAU_*, etc.)
│           │   └── engine.test.ts
│           ├── blueprints/           (Race configuration)
│           │   ├── index.ts
│           │   ├── convert-blueprint.ts
│           │   ├── raw-blueprint-schema.ts
│           │   ├── tour-of-flanders-config.ts
│           │   ├── strade-bianche-config.ts
│           │   └── registry.ts
│           └── index.ts              (Main exports)
│
├── apps/
│   └── web/
│       └── src/
│           ├── app/
│           │   ├── page.tsx          (Main dashboard, integrates everything)
│           │   ├── layout.tsx
│           │   └── globals.css
│           ├── lib/
│           │   ├── workout-generator.ts (generateWorkout, getDifficultyOverlay)
│           │   ├── export-csv.ts     (CSV export implementation)
│           │   ├── export-zwo.ts     (Zwift XML export)
│           │   ├── export-mrc.ts     (TrainerRoad/ERG export)
│           │   ├── chart-transforms.ts
│           │   ├── storage.ts
│           │   └── ... (other utilities)
│           ├── components/
│           │   ├── export-buttons.tsx (UI with FIT "coming soon" placeholder)
│           │   ├── power-chart.tsx
│           │   ├── sector-table.tsx
│           │   ├── input-panel.tsx
│           │   ├── summary-card.tsx
│           │   └── ... (UI components)
│           └── hooks/
│               ├── use-athlete-profile.ts
│               └── use-workout.ts
```
---
### 2. Key Types in packages/core/src/types/
#### **fitness.ts** - Athlete Profile
```typescript
interface FitnessSignature {
  PP: number;      // Peak Power (watts)
  HIE: number;     // High Intensity Energy (joules)
  CP: number;      // Critical Power / Threshold (watts)
}
```
#### **architect.ts** - Course Structure
```typescript
// Input from JSON blueprints
interface RaceConfig {
  race_name: string;
  total_duration_min: number;
  sectors: RaceConfigSector[];  // with climbs[], cobbles[], gravel[]
  focus_durations?: { L1, L2, L3 };
}
// Architect output (Stage 1)
interface CourseSkeleton {
  workout_duration_s: number;
  athlete: FitnessSignature;
  difficulty_overlay: DifficultyOverlay;
  sectors: SectorSkeleton[];  // events, targets, focus_duration
}
interface SectorSkeleton {
  sector_id: number;
  duration_target_s: number;
  focus_duration_s: number;    // defines XSS composition
  xss_targets: XSSTargets;
  course_events: CourseEvent[];
}
interface CourseEvent {
  event_id: string;
  event_type: "climb" | "cobbles" | "gravel" | "technical";
  intensity_range: [number, number];  // IF range
  min_recovery_s: number;
  target_mpa_recovery_pct: number | null;
  duration_mode: "mpa_driven" | "time_based";
  xssr_range: [number, number];
  is_injected?: boolean;  // gap-filler vs race event
}
interface DifficultyOverlay {
  level: "L1" | "L2" | "L3";
  target_ds: [number, number];
  mpa_floor: { f_factor: number };
  recovery_intensity: { if_range: [number, number] };
  climb_intensity: ClimbIntensitySettings;
  recovery_settings: RecoverySettings;
}
```
#### **optimizer.ts** - PowerTimeline Output
```typescript
interface PowerTimeline {
  events: TimelineEvent[];
  total_duration_s: number;
  actual_xss: XSSBreakdown;
  max_ds: number;
  validation_ready: boolean;
}
interface TimelineEvent {
  start_time_s: number;
  end_time_s: number;
  event_type: string;
  power_profile: number[];  // [power_w, power_w, ...] second-by-second
  xss_contribution: { low, high, peak };  // NO total
  mpa_at_start: number;
  mpa_at_end: number;
}
interface XSSBreakdown {
  low: number;    // Aerobic strain
  high: number;   // Glycolytic strain
  peak: number;   // PCr/Alactic strain
  total: number;  // low + high + peak
}
```
#### **simulator.ts** - Strain Calculation
```typescript
interface StrainResult {
  // Damped k (w=0.26) — used for XSS
  k_strain: number;
  strain_rate: number;
  xss_per_second: number;
  
  // Fresh k (w=0) — used for Difficulty Score
  k_strain_fresh: number;
  strain_rate_fresh: number;
  xss_per_second_fresh: number;
}
interface WorkAllocation {
  low: number;    // Aerobic (P_CP)
  high: number;   // Glycolytic (P_W')
  peak: number;   // PCr/Alactic (P_Pmax)
}
```
---
### 3. PowerTimeline Data Structure (Optimizer Output)
The **PowerTimeline** is the core output you'll convert to FIT format:
```typescript
{
  events: [
    {
      start_time_s: 0,
      end_time_s: 60,
      event_type: "steady-state",
      power_profile: [200, 200, 200, ..., 200],  // 60 values (1 per second)
      xss_contribution: { low: 0.8, high: 0.2, peak: 0 },
      mpa_at_start: 350,
      mpa_at_end: 349
    },
    {
      start_time_s: 60,
      end_time_s: 180,
      event_type: "climb",
      power_profile: [280, 290, ..., 275],  // 120 values
      xss_contribution: { low: 2.1, high: 3.4, peak: 1.2 },
      mpa_at_start: 349,
      mpa_at_end: 280
    },
    ...
  ],
  total_duration_s: 5400,  // 90 minutes
  actual_xss: { low: 45, high: 87, peak: 23, total: 155 },
  max_ds: 108,
  validation_ready: true
}
```
**Key Points:**
- Each `TimelineEvent.power_profile` is an array of second-by-second power values in watts
- The profile length equals `(end_time_s - start_time_s)`
- To get complete timeline: flatten all power_profiles in sequence
- XSS breakdown is per-event, sum all events for total
- MPA tracked at event boundaries
---
### 4. Existing Export Functionality
Three export formats already implemented in `/apps/web/src/lib/`:
#### **export-zwo.ts** (Zwift XML)
```typescript
generateZWO(timeline: PowerTimeline, cp: number): string
// Output: XML with <SteadyState> elements
// Power as fraction of FTP: power_w / cp
// Segments 2nd-level power into blocks (±5W tolerance)
```
#### **export-mrc.ts** (TrainerRoad/ERG)
```typescript
generateMRC(timeline: PowerTimeline, cp: number): string  // % of FTP
generateERG(timeline: PowerTimeline, cp: number): string  // absolute watts
// Output: Tab-delimited format with MINUTES and PERCENT/WATTS columns
// Same segmentation logic (±5W tolerance)
```
#### **export-csv.ts** (Second-by-second)
```typescript
generateCSV(timeline: PowerTimeline, diagnostics, athlete): string
// Replays MPA using simulateSecond() for each second
// Columns: time_s, power_w, mpa_w, event_type, sector_id
// Returns full second-by-second breakdown
```
**UI Integration** (`export-buttons.tsx`):
```typescript
<button disabled title="FIT export coming soon">FIT</button>
// Currently placeholder; needs generateFIT() and downloadFIT()
```
---
### 5. Core Exports (packages/core/src/index.ts)
The main API surface:
```typescript
// Types
export * from "./types/index.js"  // All types above
// Physics
export { simulateSecond, calculateStrain, calculateWorkAllocation }
// Stage 1: Architecture
export { buildCourseSkeleton }    // RaceConfig → CourseSkeleton
export { buildFromRaceConfig }    // Lower-level builder
// Stage 2: Optimization
export { optimizeWorkout }        // CourseSkeleton → OptimizeWorkoutResult
export { RACE_EVENT_LIBRARY }     // Event definitions
// Blueprints & Registry
export { getRaceConfig, listRaces, loadAndRegisterBlueprint }
```
---
### 6. apps/web/src/lib/workout-generator.ts
The high-level API that ties everything together:
```typescript
function generateWorkout(input: GenerateWorkoutInput): GenerateWorkoutOutput {
  // 1. Convert athlete profile (HIE from kJ to joules)
  const athlete = { PP: input.PP, HIE: input.HIE * 1000, CP: input.CP }
  
  // 2. Get race config from registry
  const raceConfig = getRaceConfig(input.raceId)
  
  // 3. Get difficulty overlay (L1/L2/L3 → DifficultyOverlay)
  const difficulty = getDifficultyOverlay(input.difficulty)
  
  // 4. Stage 1: Build skeleton
  const skeleton = buildCourseSkeleton(raceConfig, difficulty, ...)
  
  // 5. Stage 2: Optimize
  const result = optimizeWorkout(skeleton, {seed: Date.now()})
  
  // Returns: result.timeline (PowerTimeline) + result.diagnostics
}
```
**Difficulty Overlays:**
- **L1**: DS [65-90], MPA floor f=0.5, recovery IF [0.50-0.60], recovery 120s / 80% MPA
- **L2**: DS [90-110], MPA floor f=0.4, recovery IF [0.60-0.70], recovery 90s / 75% MPA
- **L3**: DS [110-130], MPA floor f=0.3, recovery IF [0.70-0.80], recovery 60s / 65% MPA
---
### 7. Physics Engine (packages/core/src/physics/engine.ts)
Used by FIT exporter to replay state:
```typescript
// Main simulation function
simulateSecond(power, current_mpa, wp_balance, athlete): { mpa, wp_balance }
// Linear W' depletion: wp_balance -= (power - CP)
// Exponential recovery: tau = (TAU_BASE × e^(-0.01×D_TP) + TAU_MIN) × TAU_SCALE
// MPA: PP - (PP - CP) × (W'_expended / HIE)²
// Strain calculation
calculateStrain(power, mpa, athlete): StrainResult
// k_full = (PP - MPA + CP) / (PP - P + CP)
// k_fresh = CP / (PP - P + CP)
// k_strain = k_fresh + 0.26 × (k_full - k_fresh)  [damped for XSS]
// xss_per_second = k_strain × power × (PP / CP²) × (100 / 3600)
// Work allocation across energy systems
calculateWorkAllocation(power, athlete): { low, high, peak }
```
**Key Constants:**
- `K_STRAIN_DAMPING = 0.26` (damping weight for XSS)
- TAU constants control W' recovery curve
---
### 8. Data Flow Visualization
```
┌─────────────────────────────────────────────┐
│ generateWorkout() [web/lib/workout-generator.ts]
│   Input: athlete (PP, HIE, CP), race, difficulty
└─────────────────────┬───────────────────────┘
                      │
        ┌─────────────┴─────────────┐
        │ Stage 1: Architect         │
        │ buildCourseSkeleton()      │
        │   → CourseSkeleton         │
        │   • Events with intensity   │
        │   • XSS targets per sector │
        │   • Recovery requirements  │
        └─────────────┬──────────────┘
                      │
        ┌─────────────┴────────────────┐
        │ Stage 2: Optimizer           │
        │ optimizeWorkout()            │
        │   → PowerTimeline            │
        │   • 2nd-level power profile │
        │   • MPA at boundaries       │
        │   • XSS contribution       │
        └─────────────┬────────────────┘
                      │
        ┌─────────────┴──────────────────────────────┐
        │ Exports: CSV, ZWO, MRC, ERG                 │
        │ (FIT export to be implemented)              │
        └────────────────────────────────────────────┘
```
---
### 9. Current State & Missing Piece
**What Exists:**
- ✅ Full physics engine (W' depletion, MPA calculation, strain)
- ✅ Two-stage pipeline (Architect + Optimizer)
- ✅ PowerTimeline with second-by-second power
- ✅ Three export formats (ZWO, MRC/ERG, CSV)
- ✅ Difficulty overlays (L1/L2/L3)
- ✅ Race registry (Tour of Flanders, Strade Bianche)