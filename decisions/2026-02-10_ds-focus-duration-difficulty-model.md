# ADR: DS + Focus Duration Difficulty Model

**Date:** 2026-02-10  
**Status:** Accepted  
**Session:** 007  
**Supersedes:** Crude XSS/h + global work allocation approach (Session 007 initial)

---

## Context

During Session 007, we were specifying the Difficulty Overlay Format when critical flaws were discovered in the initial approach:

**Original Approach (Flawed):**
- XSS/h targets: 55 (L1), 75 (L2), 95 (L3)
- Global work allocation percentages: 
  - L1: 90% Low / 8% High / 2% Peak
  - L2: 85% Low / 12% High / 3% Peak
  - L3: 80% Low / 15% High / 5% Peak

**Problems Identified:**
1. **XSS/h values arbitrary:** No physiological basis, athlete-agnostic
2. **Conflict:** Fixed percentages conflicted with XSS/h targets
3. **No personalization:** Same percentages for all athletes regardless of fitness signature
4. **Over-constrained:** Pre-specifying both XSS/h AND work allocation → system over-determined

**Research Discovery:**
- Xert uses DS (Difficulty Score) - an objective, athlete-agnostic intensity metric
- 3D Model Paper provides formulas for work allocation from power-duration curves
- Focus Duration can determine XSS composition personalized to each athlete

**Decision Required:** Redesign difficulty model to be objective, personalized, and mathematically sound.

---

## Decision 1: DS as Difficulty Metric (not XSS/h)

**Chosen Approach:**
```
Target DS ranges by difficulty level:
- L1 (Easy): 65-90
- L2 (Moderate): 90-110  
- L3 (Hard): 110-130

DS Calculation:
τ = Total_Duration(s) / 8
α = 1 - e^(-1/τ)
DS_t = (1 - α)·DS_{t-1} + α·XSSR_t

Validation: max(DS_t) must fall within target range (±10%)
```

**Alternatives Considered:**
1. **Keep XSS/h targets** - REJECTED
   - Arbitrary values (55, 75, 95 have no physiological basis)
   - Conflicts with work allocation percentages
   - Doesn't account for workout variability

2. **Use IF (Intensity Factor) directly** - REJECTED
   - IF doesn't capture duration/fatigue effects
   - Same IF can feel different when fatigued vs fresh
   - Less objective than DS

**Rationale:**
- DS is objective and athlete-agnostic (same DS = same perceived difficulty)
- EWMA accounts for both intensity AND duration above threshold
- Validated by Xert's methodology (DS ranges match their difficulty ratings)
- τ = duration/8 provides appropriate smoothing (~half-sector memory)

**Confidence:** HIGH
- Based on established Xert methodology
- Mathematically sound (EWMA well-understood)
- User explicitly confirmed approach

---

## Decision 2: Focus Duration Per Sector (not global work allocation)

**Chosen Approach:**
```json
{
  "focus_durations_by_sector": {
    "sector_1": 1200,  // 20 min - Neutral/stochastic
    "sector_2": 480,   // 8 min - Transition
    "sector_3": 300,   // 5 min - Race ignites
    "sector_4": 600,   // 10 min - Diesel grind
    "sector_5": 180    // 3 min - Finale sprints
  }
}
```

**From Focus Duration → Work Allocation:**
```
Step 1: Focus Power from power-duration curve
P_f = [HIE × PP + t_f × (PP - CP) × CP] / [HIE + t_f × (PP - CP)]

Step 2: Work allocation ratios (personalized per athlete)
r_low = CP / P_f
r_peak = (P_f - CP)² / [(PP - CP) × P_f]
r_high = 1 - r_low - r_peak

Step 3: Sector XSS from focus power × sector duration
XSS_rate at P_f determines sector XSS accumulation
```

**Alternatives Considered:**
1. **Keep global percentages (90/8/2, 85/12/3, 80/15/5)** - REJECTED
   - Not personalized to athlete's fitness signature
   - Same percentages for all athletes (PP=800W vs PP=1200W get same mix)
   - Doesn't capture intensity progression through race

2. **Single global focus duration** - REJECTED
   - Too crude - misses race intensity character
   - Real races have progressive intensity (neutral → ignition → finale)
   - Sector 3 (5-min focus) very different from Sector 1 (20-min focus)

**Rationale:**
- Captures intensity progression naturally (long focus → short focus → very short)
- Personalizes to each athlete's power-duration curve
- 3D Model Paper validates formulas (Equations 8-10)
- Different sectors have genuinely different intensity characters

**Confidence:** HIGH
- Mathematically validated (3D Paper)
- User explicitly confirmed approach
- Matches real race dynamics (progressive fatigue/intensity)

---

## Decision 3: MPA Floor Independent of DS

**Chosen Approach:**
```
MPA_floor = CP + f × (PP - CP)

Where f depends on workout type:
- 60-75 min HIIT: f = 0.4-0.5 (allow deeper depletion)
- 2-3h endurance: f = 0.6-0.7 (maintain reserve)

Real-time enforcement:
At each second, if predicted MPA < MPA_floor:
  → Scale target power down
  → Keep MPA ≥ floor
```

**Alternatives Considered:**
1. **Derive MPA floor from DS** - REJECTED
   - Creates unnecessary coupling
   - DS measures intensity, not safety
   - Different workout types need different safety margins

2. **Fixed MPA floor (e.g., CP + 300W)** - REJECTED
   - Not personalized (athlete with PP=800W vs PP=1200W need different floors)
   - Doesn't account for workout type (HIIT vs endurance)

**Rationale:**
- MPA floor is a SAFETY constraint, not a difficulty derivative
- f-factor accounts for workout type (shorter allows deeper, longer maintains reserve)
- Personalizes to athlete's fitness signature (scales with PP-CP range)
- Simple formula: CP + fraction of anaerobic range

**Confidence:** HIGH
- Clear separation of concerns (safety vs difficulty)
- User explicitly confirmed independence
- Flexible for different workout types

---

## Decision 4: Fixed τ = duration/8 for DS Calculation

**Chosen Approach:**
```
τ = Total_Duration(s) / 8

Example (90-min workout):
τ = 5400 / 8 = 675s ≈ 11.25 minutes

Single continuous DS throughout workout
Validation: max(DS_t) over entire workout
```

**Alternatives Considered:**
1. **τ per sector (τ = 0.4 × sector_duration)** - REJECTED
   - More complex (different τ per sector)
   - Harder to validate (5 different DS values?)
   - Original DS research used per-sector, but not necessary

2. **Fixed τ = 300s (5 minutes)** - REJECTED
   - Too responsive for long workouts (90+ min)
   - Doesn't scale with workout duration
   - Loses "sustained block" characteristic

**Rationale:**
- Simpler: Single τ for entire workout
- Scales appropriately: ~half-sector memory window
- Captures "hardest sustained block" effectively
- Easier to validate: One DS value to check

**Confidence:** HIGH
- User explicitly confirmed approach
- Mathematical soundness (EWMA well-understood)
- Simpler implementation and validation

---

## Decision 5: Total XSS Emerges from Constraints

**Chosen Approach:**
```
Inputs:
1. Total duration (user picks: 90 minutes)
2. Target DS (difficulty level: L2 → DS 100)
3. Focus durations per sector (intensity character)

Workflow:
→ Optimizer generates workout hitting DS + focus constraints
→ Simulator calculates actual XSS (emerges)
→ Validator checks: DS within range? ✓
```

**Alternatives Considered:**
1. **Pre-specify total XSS target** - REJECTED
   - Over-constrains system (DS + focus + XSS = too many targets)
   - XSS should emerge naturally from intensity profile
   - Arbitrary XSS targets conflict with DS targets

2. **Pre-specify XSS/h rate** - REJECTED
   - Same issues as XSS targets
   - XSS/h should emerge from DS + focus

**Rationale:**
- More elegant: XSS emerges from constraints, not pre-specified
- Avoids over-constraining optimizer
- Total XSS naturally satisfies: Duration + DS + Focus durations
- Focus on what user actually cares about: How hard (DS), what character (focus)

**Confidence:** HIGH
- Mathematically sound (one fewer constraint = better-constrained system)
- User explicitly confirmed approach
- Matches intuition (users pick duration + difficulty, XSS emerges)

---

## Consequences

**Benefits:**
1. **Objective Difficulty:** DS is athlete-agnostic (same DS = same perceived difficulty)
2. **Personalization:** Focus duration → work allocation personalized to each athlete's fitness
3. **Simplicity:** Fewer constraints, clearer targets (DS + focus, not XSS/h + percentages)
4. **Elegance:** Total XSS emerges naturally, not over-specified
5. **Race Realism:** Sector-specific focus captures progressive intensity through race

**Trade-offs:**
1. **More Math:** Focus Power → XSS rate calculation more complex than fixed percentages
2. **Less Intuitive:** DS less familiar than "XSS/h" (but more objective)
3. **Validation Complexity:** Need to validate DS + focus, not just XSS totals

**Implementation Impact:**
- Optimizer must calculate Focus Power per sector
- Simulator must track DS continuously (EWMA)
- Validator must check DS range + sector XSS composition

**Documentation Impact:**
- Need to explain DS concept (EWMA, τ formula)
- Need to explain Focus Duration → XSS rate relationship
- Example calculations essential for clarity

---

## Validation

**Validated Against:**
1. **DS Calculations research document** - EWMA formula, τ approach confirmed
2. **Focus Duration targets research** - Work allocation formulas (3D Paper Equations 8-10)
3. **Bucket Engine reference** - Learned from L1 conflict bug (steady + High XSS impossible)

**User Confirmation:**
- Q2: Focus Duration → Absolute Sector XSS approach ✓
- Q3: Fixed τ = duration/8 for DS calculation ✓

**Next Validation:**
- Golden workout testing with real athletes
- DS ranges may need tuning based on feel
- Focus durations may need adjustment per race type

---

## Notes

**Key Insight:** The separation of DS (objective intensity) from Focus Duration (personalized composition) is the breakthrough. Previous approaches conflated these concepts.

**Historical Context:** Bucket Engine used fixed event budgets + Peak XSS caps. WattLap uses DS targets + focus-based work allocation. More sophisticated, more personalized.

**Future Work:**
- May need race-specific DS ranges (criteriums different from XCM?)
- May need difficulty-specific focus adjustments
- Golden workout validation will inform tuning

---

## Related Decisions

- **ADR 2026-02-03:** XSS allocation semantics (budget fractions)
- **ADR 2026-02-06:** Blueprint format (terrain + MPA shape)
- **Session 006:** Simulator validation (physics equations)

---

**Status:** ACCEPTED and IMPLEMENTED in v0.5.1 specification

**Authors:** Jean-Yves (project lead), Claude (specification assistant)

**Reviewed:** User explicitly confirmed Q2 and Q3 resolutions
