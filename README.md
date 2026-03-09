# WattLap

**Tagline:** Race-specific workout generator using Xert's modified 3-parameter fitness model

**Status:** Specification Phase  
**Current Version:** 0.1.0-spec  
**Last Updated:** 2026-02-03

---

## Project Mission

Build a workout generator that creates realistic, race-specific cycling workouts matching the physiological demands of competitive events (XCM marathons, XCO MTB, criteriums, road races, gravel).

**Core Innovation:** Use Xert's modified 3-parameter fitness signature (Pmax, W', CP) to simulate second-by-second fatigue dynamics and allocate training stress across 3 energy systems.

---

## Project Structure

```
WattLap/
├── README.md              # This file - project overview
├── QUICKSTART.md          # Quick reference for both you and Claude
├── RESEARCH_PROTOCOL.md   # How to handle research without rabbit holes
├── specs/                 # Living specifications
│   ├── MASTER_SPEC.md    # Complete, always-current specification
│   └── CHANGELOG.md       # Version history of spec changes
├── decisions/             # Decision log (ADRs - Architecture Decision Records)
│   └── YYYY-MM-DD_*.md   # One file per major decision
├── sessions/              # Session notes for Claude context
│   └── session_*.md      # What we did, what's next
├── references/            # Prior work, research, related implementations
│   ├── README.md          # Index of all reference materials
│   └── *.md               # Reference documents
└── src/                   # Code goes here later (Phase 2)
```

---

## How We Work Together

### Cost-Conscious Principles
1. **Incremental progress** - Small, focused sessions
2. **No rework** - Document decisions immediately
3. **Context efficiency** - Session notes prevent re-explaining
4. **Spec-first** - No code until spec is complete

### Session Protocol
**Before each session:**
1. Claude reads `sessions/session_latest.md` to understand current state
2. Claude reads `specs/MASTER_SPEC.md` to see complete spec

**During session:**
1. Work on one focused topic
2. Make decisions explicit
3. Update spec incrementally

**End of session:**
1. Update `MASTER_SPEC.md` with changes
2. Create new session note with progress + next steps
3. Log major decisions in `decisions/`

---

## Current Phase: Specification

**Goal:** Complete a 100% specification before any coding begins.

**Progress Tracking:**
- [ ] Race Profile Format Finalized
- [ ] Event Library Format Finalized
- [ ] Optimizer Algorithm Specified
- [ ] Simulator Math Validated
- [ ] Validator Rules Defined
- [ ] Golden Workouts Created (5 minimum)

**Next Session:** [See `sessions/session_latest.md`]

---

## Quick Start for New Sessions

```bash
# Claude: Read these files first
cat sessions/session_latest.md
cat specs/MASTER_SPEC.md

# Then we continue from there
```

---

## Resources

**Primary Source Materials:**
- Original spec document: `/mnt/user-data/uploads/PROJECT_RESTART_SPEC_V2_CORRECTED.md`
- Research papers: `/mnt/user-data/uploads/*.pdf`
- Race profiles: `/mnt/user-data/uploads/xcm-marathon.json`
- Event library: `/mnt/user-data/uploads/race_events_library.json`
- Conversation transcript: `/mnt/transcripts/2026-02-03-05-17-55-xert-race-workout-simulator-spec-review.txt`

**Reference Implementations & Prior Work:**
- See `references/` folder for indexed materials
- Key reference: Race Simulation Bucket Engine (working TypeScript implementation)
