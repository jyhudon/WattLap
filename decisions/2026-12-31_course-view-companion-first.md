# Course view follows the ride as a companion screen first

**Date:** 2026-12-31
**Status:** Accepted
**Deciders:** Jean-Yves
**Tags:** course-view, companion, 2d, 3d

## Context

An optional module will show the generated course, the rider's progress and the race story. WattLap exports a file and does not know when the rider starts, pauses or stops. The first version needs a way to follow the ride.

## Decision

The first version is a companion screen. The rider rides in their usual app and presses Start in WattLap at the same time.

## Consequences

### Positive
- Works with any trainer and any app
- Tests whether the course and story feel like a real race before the costlier trainer work

### Negative
- Can drift if the rider pauses; the screen needs nudge and sync buttons
- No live power, so the race cannot react to the rider yet

## Alternatives considered

1. **WattLap controls the trainer.** Exact position and live power, but more to build first, and needs Chrome or Edge. Kept for a later phase.
2. **Preview only.** Quickest, least immersive. Included as part of the companion version.

Specification: `specs/COURSE_VIEW_SPEC.md`
