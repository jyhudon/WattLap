# WattLap Quick Start Guide

## For You (Project Lead)

### Starting a New Session

**What to tell Claude:**
```
"Let's continue WattLap. Read the session notes and master spec."
```

Claude will then:
1. Read `/Users/jyhud/WattLap/sessions/session_001_2026-02-03.md` (or latest)
2. Read `/Users/jyhud/WattLap/specs/MASTER_SPEC.md`
3. Tell you where we are and what's next

### During Session

**Make progress on one focused topic** - don't try to solve everything at once.

**When making decisions:**
- Be explicit: "Let's decide this means X, not Y"
- Claude will log it in `decisions/`

**When clarifying spec:**
- Claude will update `MASTER_SPEC.md` incrementally
- Changes logged in `specs/CHANGELOG.md`

### Ending Session

**What to tell Claude:**
```
"Let's wrap up. Update the session notes with what we did and what's next."
```

Claude will:
1. Update `MASTER_SPEC.md` with any changes
2. Create new session file with progress summary
3. List clear next steps

---

## For Claude

### Session Start Protocol

```bash
# 1. Read latest session
cat /Users/jyhud/WattLap/sessions/session_001_2026-02-03.md

# 2. Read master spec
cat /Users/jyhud/WattLap/specs/MASTER_SPEC.md

# 3. Tell user:
# - Where we are
# - What we're working on today
# - Any blockers
```

### During Work

**When updating spec:**
1. Edit `MASTER_SPEC.md` with changes
2. Add entry to `CHANGELOG.md`

**When making decisions:**
1. Create ADR file: `decisions/YYYY-MM-DD_title.md`
2. Use template from `decisions/README.md`

**Keep focused:**
- One topic per session
- Finish what you start
- Don't jump around

### Session End Protocol

```bash
# 1. Finalize MASTER_SPEC.md
# 2. Update CHANGELOG.md
# 3. Create new session file: sessions/session_NNN_YYYY-MM-DD.md
# 4. Summary should include:
#    - What we did
#    - Decisions made
#    - Next steps (specific and actionable)
```

---

## File Locations Reference

```
/Users/jyhud/WattLap/
├── README.md                    # Project overview
├── specs/
│   ├── MASTER_SPEC.md          # THE specification (always current)
│   └── CHANGELOG.md             # Version history
├── decisions/
│   ├── README.md                # ADR template
│   └── YYYY-MM-DD_title.md     # Individual decisions
├── sessions/
│   └── session_NNN_YYYY-MM-DD.md  # Session notes
└── [src/]                       # Code (Phase 2)
```

---

## Cost-Conscious Reminders

✅ **DO:**
- Read session notes before starting
- Work incrementally
- Document as you go
- Finish one thing before starting another

❌ **DON'T:**
- Re-explain what's already documented
- Jump between topics
- Make changes without documenting
- Start coding before spec is 100%

---

## Current Phase: Specification

**Goal:** 100% complete specification before any coding.

**Progress:** See `specs/CHANGELOG.md` and session notes.

**Next:** See latest session file for specific next steps.
