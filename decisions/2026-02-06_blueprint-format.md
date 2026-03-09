# Decision: Race Blueprint Format Architecture

**Date:** 2026-02-06  
**Status:** Accepted  
**Deciders:** Jean-Yves (Project Lead), Claude (AI Assistant)

---

## Context

WattLap needs a way to define race characteristics that:
1. Captures what makes a race "feel" like that specific race
2. Can be normalized from full-length races (4+ hours) to workout durations (60-90 min)
3. Preserves physiological demands across different difficulty levels
4. Enables workout variety through intelligent variation

**Research Finding:** No existing methodology in academic literature or industry practice for race characterization and normalization that preserves W'/MPA patterns.

---

## Decision 1: Blueprint/Difficulty Separation

### What We Decided
Race definitions split into two independent components:
- **Blueprint:** Race character (terrain, MPA pattern shape, sector structure)
- **Difficulty Overlay:** Execution intensity (XSS/h, power zones, MPA depths)

### Rationale
**Analogy:** Blueprint = sheet music, Difficulty = tempo marking

**Benefits:**
- Same race can be ridden at L1 (Easy), L2 (Moderate), L3 (Hard)
- Blueprint defines "what" (Flanders cobbles, Kwaremont, Paterberg)
- Overlay defines "how hard" (90 XSS/h vs 120 XSS/h)
- Enables reusable blueprints across training phases

**Alternative Considered:** Single monolithic race profile with baked-in difficulty
- **Rejected because:** Would require 3 copies of same race (L1/L2/L3), violates DRY principle

### Confidence Level
**High** - User confirmed this matches mental model

### Consequences
**Positive:**
- Blueprint library is reusable
- Difficulty scaling is centralized
- Clean separation of concerns

**Negative:**
- More complex data model (two files instead of one)
- Must define how overlay applies to blueprint

**Mitigation:** Create clear combination rules in Difficulty Overlay Format spec (Session 007)

---

## Decision 2: Climb Library with Ranges (Not Fixed Sequence)

### What We Decided
Terrain features (climbs, cobbles) defined as:
- **Library entries** with characteristic ranges (gradient, duration, surface)
- **Random selection** by Architect from library within sector count ranges
- **Variability** across workouts via random draws

### Rationale
**Problem:** Fixed sequences create robotic, repetitive workouts

**Solution:** 
- Define Kwaremont as: [1800-2400s, 3-5%, cobbles, grinder]
- Architect randomly picks: 2100s, 4.2% for this workout
- Next workout: Same climb, different execution (2250s, 3.8%)

**Benefits:**
- Workout variety without manual creation
- Realistic variation (real climbs vary by approach, wind, fatigue)
- Library is maintainable (update ranges, not every workout)

**Alternative Considered:** Fixed climb sequences with exact durations
- **Rejected because:** Every workout feels identical, users get bored

### Confidence Level
**High** - User confirmed, aligns with adaptive recovery needs

### Consequences
**Positive:**
- Natural workout variety
- Single blueprint generates infinite variations
- Realistic race simulation (no two races identical)

**Negative:**
- Must define reasonable ranges (requires testing)
- Random selection needs bounds (can't pick 60s Kwaremont)

**Mitigation:** Validate ranges against real race data, user testing for "feel"

---

## Decision 3: Spacing as Guideline, Not Constraint

### What We Decided
Sector definitions include spacing guidelines (e.g., "120-240s between climbs") but:
- **Architect treats as GUIDELINE** when placing terrain
- **Optimizer has FULL CONTROL** over actual spacing
- Spacing determined by adaptive recovery needs, not rigid rules

### Rationale
**Critical for Adaptive Recovery (the secret sauce):**

Optimizer must decide:
- Hard climb → MPA at 60% → Need 180s recovery to reach 95% MPA
- Moderate surge → MPA at 85% → Only need 60s recovery
- Tactical attack → Stack efforts with 0s recovery

**Fixed spacing breaks this:**
- "Always 120s recovery" ignores MPA state
- Causes XSS overshoots (too much recovery) or MPA violations (too little)

**Alternative Considered:** Rigid spacing constraints enforced by Architect
- **Rejected because:** Prevents adaptive recovery, caused failures in Bucket Engine

### Confidence Level
**High** - This enables WattLap's key differentiator

### Consequences
**Positive:**
- Enables MPA-aware recovery (adaptive, not robotic)
- Optimizer can hit XSS targets precisely
- Realistic race dynamics (recovery varies by situation)

**Negative:**
- Spacing becomes emergent (harder to predict)
- Architect can't guarantee final workout structure

**Mitigation:** 
- Spacing guidelines still constrain Architect's initial placement
- Optimizer respects sector XSS budgets (prevents runaway)
- Visual validation via MPA curve overlay

---

## Decision 4: 5-Sector Fatigue Structure

### What We Decided
Blueprints divide workouts into **5 progressive fatigue sectors:**

1. **Neutral / Arm-Wrestle (35% duration)** - Stochastic, full recovery
2. **Transition (22%)** - Fatigue begins, MPA trends down
3. **Race Ignites (19%)** - Sawtooth MPA, survival mode
4. **Pre-Finale (12%)** - Sustained depletion, diesel suffering
5. **Finale (12%)** - Maximal from depleted state

### Rationale
**Derived from Tour of Flanders analysis:**
- Real races show distinct fatigue phases
- Not uniform intensity distribution
- Psychological + physiological progression matters

**Why 5 sectors:**
- 3 sectors: Too coarse, misses fatigue nuances
- 7+ sectors: Over-specified, too rigid
- 5 sectors: Goldilocks (matches real race feel)

**Alternative Considered:** 
- **3 sectors (Start/Middle/End):** Too simplistic, loses race character
- **Phase-based (from Race Profile):** Different purpose (XSS allocation vs fatigue)

### Confidence Level
**Medium-High** - Based on one race analysis, may need adjustment for other race types

### Consequences
**Positive:**
- Matches natural fatigue progression
- Captures "story arc" of races
- Generalizes across race types (criterium = different sector fractions)

**Negative:**
- Sector count fixed (might not fit all races)
- Duration fractions are estimates (need validation)

**Mitigation:**
- Test with multiple race types (Session 007+)
- Allow sector fraction tuning per race type
- User feedback: "Does this feel right?"

---

## Decision 5: MPA as Primary Metric (Over W' Balance)

### What We Decided
Use **MPA (Maximum Power Available)** as primary metric for:
- Defining sector fatigue patterns
- Guiding optimizer recovery decisions
- Validating workout character

**W' balance is internal state, MPA is what optimizer sees.**

### Rationale
**Intuitive for Optimizer Logic:**
- MPA = "How much power can I produce right now?"
- Easier to reason about: "Need MPA at 95% before next climb"
- Direct connection to power output limits

**W' balance less intuitive:**
- "25kJ remaining" - what does that mean for next effort?
- Requires conversion to power limits
- Extra cognitive load

**Alternative Considered:** Use W' balance as primary metric
- **Rejected because:** Less intuitive for optimizer decision logic

### Confidence Level
**High** - MPA is the natural interface for optimizer

### Consequences
**Positive:**
- Optimizer logic cleaner
- MPA curve overlay for validation
- Direct power-based reasoning

**Negative:**
- Must calculate W' balance internally (for physics)
- Two related metrics (could confuse)

**Mitigation:**
- Clear documentation: MPA = interface, W' = internal state
- Simulator handles conversion transparently

---

## Validation Approach

**Visual MPA Curve Overlay:**
1. Generate workout from blueprint + overlay
2. Simulate to produce MPA curve
3. Compare curve SHAPE to real race
4. Verify: dip count, timing, character match

**User Testing:**
- Rider completes workout
- Feedback: "Does this feel like [race]?"
- Iterate blueprint based on feel

**Acceptance Criteria:**
- MPA curve visually similar to real race
- Rider: "Yes, this feels like Flanders"
- Workout variety confirmed (5+ generations unique)

---

## References

- **Session 005 Notes:** `/sessions/session_005_2026-02-06.md`
- **Tour of Flanders Analysis:** `/references/Tour of Flanders blueprint.md`
- **MASTER_SPEC v0.4.0:** Race Blueprint Format section
- **CHANGELOG v0.4.0:** Complete feature list

---

## Notes

**Novel Territory:** No existing academic or industry methodology for race blueprint normalization that preserves W'/MPA patterns. WattLap is pioneering this approach.

**Key Insight:** W'/MPA dynamics are PRIMARY race characteristic, not secondary to terrain features.

**Critical Innovation:** Adaptive recovery (MPA-aware, not pre-programmed) is WattLap's "secret sauce" that enables realistic race simulation.
