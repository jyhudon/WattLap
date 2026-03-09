# ADR: Optimizer Uses Flexible Scaffold (Not Rigid Timeline)

**Date:** 2026-02-15  
**Status:** Accepted  
**Context:** Session 009 - Optimizer Algorithm Specification  
**Decision Maker:** Jean-Yves + Claude

---

## Context

WattLap's two-stage architecture requires the Architect to hand off course structure to the Optimizer. The critical design question: Should this handoff be a **rigid timeline** (fixed timestamps) or a **flexible scaffold** (sequenced list with duration ranges)?

---

## Decision

The Architect produces a **flexible scaffold** — a sequenced list of course events with position hints and duration ranges, but NO absolute timestamps.

The Optimizer decides actual timing dynamically as it executes second-by-second simulation.

---

## Rationale

### 1. Adaptive Recovery Requires Flexibility

**Core Innovation:** Recovery duration is MPA-driven, not pre-programmed.

After a hard climb that depletes MPA to 60%:
- Required recovery time depends on: current MPA state, target recovery %, recovery IF
- Cannot be pre-computed by Architect
- Optimizer must calculate in real-time using W' balance dynamics

**Example:**
```
After Kwaremont climb (MPA → 60% of PP):
  L1 (IF 0.55 recovery): ~5 minutes to 95% MPA
  L2 (IF 0.65 recovery): ~3 minutes to 90% MPA
  L3 (IF 0.75 recovery): ~2 minutes to 85% MPA
```

Recovery duration emerges from physics — cannot be fixed at Architect stage.

### 2. MPA-Driven Event Duration

Supra-threshold events terminate when **target MPA depletion** is reached, not at fixed time.

**Example (Moderate Surge: 15% MPA depletion target):**
- Fresh athlete (MPA = PP): Takes 45 seconds at IF 1.20
- Fatigued athlete (MPA = 75% of PP): Takes 30 seconds OR cannot execute safely
- Duration depends on current W' balance state

Rigid timestamps would break this physiological realism.

### 3. Athlete Variability

Different athletes climb same terrain at different absolute power:
- CP=200W rider: Kwaremont at 216W (IF 1.08)
- CP=350W rider: Kwaremont at 378W (IF 1.08)

Duration to hit same relative intensity differs between athletes. Skeleton must accommodate without athlete-specific re-specification.

### 4. Variety Mechanisms

Optimizer introduces controlled randomness:
- Intensity jitter within event ranges
- Recovery duration variation (within MPA safety)
- Event substitution when equivalent options exist

Same skeleton → slightly different workout each generation.

Rigid timeline would eliminate variety, creating robotic workouts.

### 5. Learned from Bucket Engine Failure

Reference implementation (`race_simulation_bucket_engine_handover.md`) used pre-programmed recovery patterns:
- Fixed 2-minute recovery after climbs
- Result: Workouts felt "mechanical" and "unrealistic"
- WattLap's adaptive recovery is the key differentiator

Flexible scaffold enables this innovation; rigid timeline would replicate Bucket Engine's failure.

---

## Alternatives Considered

### Alternative A: Rigid Timeline (Fixed Timestamps)

**Approach:** Architect assigns absolute timestamps to all events.

```typescript
type CourseEvent = {
  start_time_s: number;  // Fixed
  end_time_s: number;    // Fixed
  ...
}
```

**Rejected Because:**
- ❌ Breaks adaptive recovery (core innovation lost)
- ❌ Cannot handle MPA-driven event termination
- ❌ Over-constrains Optimizer → constraint violations inevitable
- ❌ Eliminates variety mechanisms
- ❌ Replicates Bucket Engine's mechanical failure mode

### Alternative B: Hybrid (Fixed Course, Flexible Tactical)

**Approach:** Course events get fixed timestamps, tactical events are flexible.

**Rejected Because:**
- ❌ Course events also need MPA-driven duration (climb execution time varies)
- ❌ Recovery after course events must be adaptive
- ❌ Creates artificial distinction between event types
- ❌ Partial constraint still breaks Optimizer freedom

---

## Consequences

### Positive

✅ **Adaptive Recovery Enabled:** Optimizer can compute recovery duration from real-time MPA state (differentiator vs all existing implementations)

✅ **Physiological Realism:** MPA-driven event termination produces realistic effort patterns

✅ **Athlete-Agnostic:** Same skeleton works for CP=200W and CP=350W riders without modification

✅ **Variety:** Controlled randomness prevents robotic workout patterns

✅ **Constraint Satisfaction:** Optimizer has freedom to meet XSS targets without timeline conflicts

### Negative (Managed)

⚠️ **Complexity:** Optimizer must track state second-by-second (but it must do this anyway for physics)

⚠️ **Debugging:** Cannot trace issues to fixed timestamps (but logging actual timeline in output solves this)

⚠️ **Validation:** Must verify workout structure matches intent (but Validator does this regardless)

### Implementation Requirements

**Architect Must Provide:**
- Sequenced list (ordered by sector, position within sector)
- Duration ranges (min-max) for each event
- Intensity guidance (IF ranges from Difficulty Overlay)
- Recovery hints (min duration, target MPA recovery %)

**Optimizer Must Compute:**
- Absolute start/end times as workout is built
- Actual event durations (within ranges, driven by MPA)
- Recovery durations (adaptive, from W' balance dynamics)
- Gap-filling between course events (XSS-driven)

---

## Validation

**How We'll Verify This Decision:**

1. **Golden Workouts:** Generate 5 workouts from same blueprint at different difficulty levels
   - Verify: Same course structure (hills in same order)
   - Verify: Different recovery durations (L1 longer than L3)
   - Verify: Different climb intensities (same terrain, different watts)

2. **Variety Test:** Generate same blueprint 10 times
   - Verify: Different climb selections (when range allows)
   - Verify: Different recovery durations (within safety bounds)
   - Verify: No two workouts identical (unless explicitly seeded)

3. **Adaptive Recovery Test:** Track MPA after hard climbs
   - Verify: Recovery duration correlates with MPA depletion depth
   - Verify: Higher IF recovery → shorter duration (faster W' reconstitution blocked)
   - Verify: MPA reaches target % before next supra-threshold event

---

## References

- **Bucket Engine Handover:** Section 6 "Known Bugs" — mechanical recovery patterns identified as key weakness
- **Session 009 Plan:** Step 1 explicitly frames this as "key decision to lock in"
- **Event Library Spec:** MPA-driven duration for all supra-threshold events (requires flexible scaffold)
- **Difficulty Overlay Spec:** Recovery IF ranges per level (enables adaptive recovery)

---

## Status

**Accepted:** 2026-02-15  
**Implemented:** Pending (spec complete, code Phase 2)  
**Confidence:** High — this decision is foundational and non-negotiable for WattLap's core innovation
