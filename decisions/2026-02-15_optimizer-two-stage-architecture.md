# ADR: Two-Stage Optimizer Architecture (Architect + Optimizer)

**Date:** 2026-02-15  
**Status:** Accepted  
**Context:** Session 009 - Optimizer Algorithm Specification (Step 1 of 10)

---

## Context

The Optimizer Algorithm specification requires defining how race blueprints (terrain, MPA patterns, sector structure) combine with difficulty overlays (intensity targets, recovery IF ranges) to produce actual workout timelines.

Two architectural approaches were considered:

### Option A: Rigid Timeline Architecture
- Architect pre-computes absolute timestamps for all events
- Blueprint specifies: "Kwaremont climb at minute 42:30, duration 2:15"
- Optimizer fills gaps with pre-determined recovery durations
- Recovery duration specified in blueprint: "3:00 between climbs"

### Option B: Flexible Scaffold Architecture  
- Architect produces sequenced list of course events with position hints
- Blueprint specifies: "Kwaremont climb in Sector 3, position 2 of 4"
- Optimizer determines actual timing, recovery duration based on real-time MPA state
- Recovery emerges from: current MPA → target recovery % → W' dynamics → duration

---

## Decision

**Adopt Option B: Flexible Scaffold Architecture**

The Architect produces a **course skeleton** — a sequenced list of course events (climbs, cobbles, technical sections) with:
- Sector assignment (1-5)
- Position within sector (sequence order, not absolute time)
- Duration ranges (not fixed durations)
- Intensity ranges (not fixed power)

The Optimizer receives this skeleton + difficulty overlay + athlete signature and:
- Fills tactical events (surges, attacks) between course events
- Determines recovery duration dynamically based on MPA recovery needs
- Applies difficulty-specific intensity to all events
- Produces absolute timeline with second-by-second power

---

## Rationale

### 1. Adaptive Recovery is WattLap's Core Innovation

**The Problem Rigid Timelines Solve Poorly:**

After Kwaremont climb (MPA depleted to 60% of PP), how long should recovery be?

**Rigid Approach:**
- Blueprint says: "3:00 recovery"
- Works for CP=250W athlete: 3 min at IF 0.65 → MPA recovers to 90%
- Fails for CP=350W athlete: same 3 min → MPA only recovers to 75%
- Fails if athlete is more fatigued than expected

**Adaptive Approach:**
- Blueprint says: "Target 90% MPA recovery"
- Optimizer computes: Given current MPA, IF 0.65, target 90%
  - CP=250W: Needs 2:45
  - CP=350W: Needs 3:20
  - More fatigued: Needs longer
- Recovery duration emerges naturally from W' balance differential equation

**Verdict:** Adaptive recovery cannot work with rigid timestamps. MPA-driven recovery requires flexibility.

### 2. MPA-Driven Event Duration Requires Flexibility

**The Problem:**

Surge events in WattLap don't have fixed durations — they have **target MPA depletion %**:
- "Moderate surge: 15% MPA depletion"
- Fresh athlete: Takes 45s to deplete 15%
- Fatigued athlete: Takes 30s (or can't execute safely)

**If blueprint specified:** "Moderate surge, 45s duration"
- Works for fresh athlete
- Fails for fatigued athlete (either undershoots depletion or violates safety)

**Flexible scaffold allows:** 
- Event stops when depletion target reached
- Duration emerges from current MPA state
- Same event definition works for all fatigue states

### 3. Athlete Variability

**The Problem:**

Two athletes (CP=200W vs CP=350W) climb same 5% gradient:
- Athlete A: 280W effort (IF 1.40) → Very hard
- Athlete B: 420W effort (IF 1.20) → Moderate

To achieve same relative intensity (IF 1.08):
- Athlete A: 216W, slower speed, longer duration
- Athlete B: 378W, faster speed, shorter duration

**Rigid timeline:** "Climb takes 2:15" — works for average athlete, fails for extremes

**Flexible scaffold:** "Climb gradient 5%, duration range 1:45-2:45" — Optimizer selects appropriate duration for athlete's CP

### 4. Variety Mechanisms Need Breathing Room

**The Goal:** Same blueprint → slightly different workout each generation

**Variety techniques:**
- Jitter event intensity (within range)
- Vary recovery duration (as long as MPA target met)
- Occasionally substitute equivalent events
- Controlled randomness in event sequencing

**Rigid timeline prevents:** All variety (timestamps locked in)

**Flexible scaffold enables:** Variety while respecting physiological constraints

---

## Consequences

### Positive

✅ **Adaptive recovery works:** Core WattLap innovation preserved  
✅ **MPA-driven events work:** Depletion-based termination possible  
✅ **Athlete-agnostic blueprints:** Same blueprint for CP=200W and CP=350W riders  
✅ **Variety mechanisms enabled:** Workouts feel fresh, not robotic  
✅ **Safety maintained:** Optimizer checks MPA floor at every placement decision  

### Negative

❌ **More complex Optimizer:** Must track MPA state second-by-second during generation  
❌ **No duration guarantees:** 90-min target might result in 87-93 min actual  
❌ **Harder to debug:** Can't point to blueprint timestamp for issue  

### Mitigations

- **Complexity:** Worth it for adaptive recovery (core value prop)
- **Duration variance:** ±5% is acceptable (90 min ± 4.5 min)
- **Debugging:** Comprehensive logging of Optimizer decisions

---

## Implementation Impact

### Architect Responsibilities

**Produces:**
```typescript
type CourseSkeleton = {
  workout_duration_s: number;
  athlete: FitnessSignature;
  difficulty_overlay: DifficultyOverlay;
  sectors: SectorSkeleton[];  // One per sector (1-5)
};

type SectorSkeleton = {
  sector_id: 1 | 2 | 3 | 4 | 5;
  duration_target_s: number;     // Target, not rigid
  xss_targets: { low, high, peak };
  course_events: CourseEvent[];   // Sequenced list
};

type CourseEvent = {
  event_name: string;
  event_type: "climb" | "cobbles" | "technical";
  position_in_sector: number;     // Sequence, NO timestamp
  terrain_spec: {
    duration_range_s: [number, number];  // Range, not fixed
    intensity_range: { if_min, if_max };
  };
  min_recovery_s: number;          // Minimum safety gap
  target_mpa_recovery_pct: number; // Adaptive recovery target
};
```

**Does NOT produce:** Absolute timestamps, fixed durations, fixed power levels

### Optimizer Responsibilities

**Receives:** Course skeleton + Difficulty overlay + Athlete signature

**Produces:** Absolute timeline with second-by-second power

**Process:**
1. Initialize: `current_time = 0, current_mpa = PP`
2. For each sector:
   - For each course event in sector:
     - If time since last event < min_recovery_s: Insert recovery
     - If MPA < target recovery level: Insert adaptive recovery
     - Place course event with difficulty-specified intensity
     - Update MPA based on event's depletion
   - Fill remaining sector time with tactical events (surges, attacks)
   - Check XSS gap, adjust tactical event selection
3. Validate: Total duration within ±5% of target

---

## Alternative Considered: Hybrid Approach

**Idea:** Fixed timestamps for course events, flexible for tactical events

**Why Rejected:**

Course events need adaptive recovery too:
- After Kwaremont climb, need X minutes recovery
- X depends on climb intensity (difficulty-dependent)
- X depends on pre-climb MPA state (fatigue-dependent)
- Cannot fix recovery timestamp in blueprint

If course events need flexibility, may as well make entire scaffold flexible.

---

## Validation Approach

**How to validate this decision was correct:**

1. **Generate same blueprint at L1/L2/L3**
   - Should produce 3 distinct workouts
   - Same race character, different intensities
   - Validate: DS targets hit, sector XSS ratios correct

2. **Generate for athletes with different CP**
   - CP=200W vs CP=350W
   - Should produce appropriate absolute watts
   - Validate: IF targets equivalent, duration variance reasonable

3. **Test adaptive recovery**
   - Place hard climb, monitor recovery duration
   - Should vary based on pre-climb MPA state
   - Validate: MPA recovery targets achieved

4. **Variety test**
   - Generate same blueprint 10 times
   - Should see variety in event timing, intensity jitter
   - Validate: Not identical, but same overall character

---

## References

- **Bucket Engine:** Rigid timeline, pre-programmed recovery → "robotic feel"
- **Event Library:** MPA-driven duration spec requires flexible scaffold
- **Difficulty Overlay:** Focus duration per sector → different intensity progression
- **Race Blueprint:** Terrain features, not timestamps

---

## Notes

This decision is fundamental to WattLap's architecture. If we discover it's wrong during implementation, it will require major refactoring.

**Confidence Level:** High

**Reasoning:**
- Adaptive recovery is explicitly called out as the "secret sauce"
- MPA-driven event duration is spec'd into Event Library
- All reference materials point toward flexibility
- Rigidity caused problems in Bucket Engine

**Sign-off:** Locked in for Session 009 specification work.
