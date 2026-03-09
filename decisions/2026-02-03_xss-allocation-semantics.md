# 002. XSS Allocation Semantics: Budget Allocation Across Phases

**Date:** 2026-02-03  
**Status:** Accepted  
**Deciders:** Project lead + Claude (Session 002)  
**Tags:** xss, allocation, race-profiles, optimizer, architecture

---

## Context

Race profiles define phases with XSS allocation values (Low, High, Peak). Initial specification was ambiguous about what these values mean:

**Option A:** Budget Allocation (across phases)
- "Phase 1 consumes 25% of total workout Low XSS"
- All phases together = 100% of each XSS type

**Option B:** Composition Target (within phase)
- "Phase 1's XSS should be 25% Low, 20% High, 25% Peak"
- Each phase independently defines its composition

Current XCM profile values didn't satisfy either interpretation (didn't sum correctly).

**Blocking:** Can't finalize race profile format or optimizer algorithm without resolving this.

---

## Decision

**Use Budget Allocation (Option A):** Phase allocations represent fractions of total workout XSS that each phase should consume.

**All phase allocations must sum to 1.0 per XSS type (Low, High, Peak).**

**Normalized XCM Example:**
```
         Low    High   Peak
Phase 1: 0.23   0.19   0.24
Phase 2: 0.42   0.10   0.05
Phase 3: 0.19   0.52   0.33
Phase 4: 0.17   0.19   0.38
─────────────────────────────
Sum:     1.01   1.00   1.00  ✅
```

**Phase Naming:**
- Phase 0: Warmup (null allocation - contributes XSS but no target)
- Phases 1-4: Main workout phases
- Phase 5: Cooldown (null allocation - contributes XSS but no target)

**Warmup/Cooldown Accounting:**
- Contribute to total workout XSS (primarily Low)
- Optimizer estimates their contribution
- Adjusts Phase 1-4 targets to hit overall workout goal

---

## Rationale

### User's Vision
> "The goal is to split the race into phases, each phase has its unique energy expenditure. The method I chose was to allocate a XSS budget to each phase with its own low, high and peak XSS."

This directly describes budget allocation, not composition.

### Mathematical Clarity
- Budget approach: Optimizer tracks remaining XSS buckets
- Phases work together to hit workout-level targets
- Clear validation: Did we consume the allocated budgets?

### Reference Implementation
- Race Simulation Bucket Engine used budget allocation successfully
- Proven in production with validated physics
- Encountered bugs (L1 conflict) that we can avoid

### Race Design Philosophy
Different race types have different energy expenditure patterns:
- **Cyclocross:** Explosive start (high Peak allocation early)
- **XCM Marathon:** Calm start (low Peak allocation early)
- **Criterium:** Constant surges (distributed High/Peak)

Budget allocation naturally models this: "Start phase gets X% of workout's Peak XSS budget because this race type has an explosive start."

---

## Consequences

### Positive
✅ Clear optimizer logic: Fill phases to meet budget targets  
✅ Flexible race design: Adjust budgets to model different race characters  
✅ Proven approach: Reference implementation validates feasibility  
✅ Clean validation: Sum of consumed = sum of allocated  
✅ Intuitive for coaches: "This phase should contain 25% of the hard work"

### Negative
❌ **Requires tuning:** Initial budget values are educated guesses  
❌ **Real-world testing needed:** Only riders can validate if budgets feel like real races  
❌ **Complexity:** More complex than "each phase is X% composition"

### Mitigations
- **Tuning requirement:** Document as expected, create developer/coach editing interface
- **Testing protocol:** Golden workouts + rider feedback loop
- **Complexity:** Comprehensive spec documentation, clear examples

---

## Implementation Requirements

### 1. Race Profile Format
- All phase allocations (Low, High, Peak) must sum to 1.0
- Warmup (Phase 0) and Cooldown (Phase 5) have `null` allocations
- Validation: Reject profiles where allocations don't sum to 1.0 ± 0.01

### 2. Optimizer Algorithm
- Track remaining XSS buckets: `{low: X, high: Y, peak: Z}`
- For each phase: Consume allocated fraction of each bucket
- Account for Warmup/Cooldown contribution before Phase 1

### 3. Validator
- Verify actual XSS consumed per phase matches allocated budgets ± tolerance
- Report per-phase budget achievement as validation metric

### 4. Developer Tools (Phase 2)
- UI for editing phase budgets
- Visualization of budget allocation vs actual consumption
- Real-time focus calculation as budgets adjust

---

## Difficulty Scaling Clarification

**Phase budgets do NOT change with difficulty.**

**What changes:**
- **XSS/hour:** L1=55, L2=75, L3=95
- **Total XSS:** Scales with XSS/h × duration
- **Absolute XSS amounts:** More Low, High, Peak in harder workouts
- **Focus:** Emerges from higher XSS/h (more strain → shorter focus)

**Example (90-minute XCM):**
```
         Total   Low (42%)  High (10%)  Peak (5%)
L1 (55):  82.5    34.6       8.3         4.1
L2 (75): 112.5    47.2      11.3         5.6
L3 (95): 142.5    59.9      14.3         7.1
```

Phase 2 (Diesel) always gets 42% of Low XSS, but that's 34.6 for L1 vs 59.9 for L3.

---

## Focus Semantics Integration

**Focus is a soft target, not a hard constraint.**

**Key principle:**
> "Workouts with similar Low/High/Peak totals, but more bunched supra-threshold work and less recovery, will tend to have a slightly shorter Focus, even at the same duration and similar total XSS."

**Role:**
- **Generation:** Emerges from XSS composition and phase structure
- **Validation:** Check if actual focus falls within expected range for race type × difficulty

**Tuning note:** Focus targets may require adjustment based on real-world testing.

---

## Related Decisions

- Project naming: WattLap (ADR 001)
- Optimizer algorithm: TBD
- Validation criteria: TBD

---

## References

- Session notes: `sessions/session_002_2026-02-03.md`
- Reference implementation: `references/race_simulation_bucket_engine_handover.md`
- Original race profile: `/mnt/user-data/uploads/xcm-marathon.json`

---

## Future Tuning Required

**Phase budgets are initial estimates.** Real-world validation needed:

1. Create golden workouts with current budgets
2. Have riders test and provide feedback
3. Adjust budgets based on "Does this feel like a real [race type]?"
4. Document tuning methodology for future race types

**Developer/Coach editing interface** (Phase 2 requirement):
- Visual budget editor
- Real-time focus calculation
- Comparison with reference workouts
- Export/import budget configurations
