# Short laps are repeated until the workout time runs out

**Date:** 2026-12-31
**Status:** Accepted
**Deciders:** Jean-Yves
**Tags:** import, laps, architect

## Context

The Architect condenses a race into the chosen time. A lap of the Montréal Worlds takes the winner under 20 minutes, so there is nothing to condense: the lap would be stretched, or features dropped. Jean-Yves: "In the case of a short lap, we should lap until the duration runs out [...] if expected lap time less than 60min then use integrale lap features in full."

## Decision

- A race file can say `is_lap: true`. Its distance, climbing and time are then for one lap. Only such a file is repeated, and only when its lap time is under 60 minutes.
- The laps are written out as one longer race (`packages/course-files/src/laps.ts`). The Architect and Optimizer build that race as usual. **The engine, Architect, Optimizer and built-in races are not changed.**
- Whole laps only, so the workout ends on the finish line. The road between the features gets a little longer or shorter to fit. The features do not.
- Every feature is in every lap. Where the Optimizer drops one or cuts it short, the invented attacks of that lap are removed first. Then recoveries get shorter or that climb gets a little easier, and the Optimizer runs again.
- Efforts grow from 6% below the file's figure on the first lap to 6% above it on the last.

## Consequences

- Tested with the Montréal lap at 60 to 180 minutes on all three levels: no feature missing, every one at least 95% of its planned time, workouts within 6 minutes of the chosen time.
- Up to nine sectors, because the engine raises its fatigue floor with each one. More laps than that share sectors.

## Alternatives considered

1. **The layout step for Zwift routes** (`packages/zwift-routes`). It ties a workout to kilometres ridden in Zwift. A race workout is a timed file.
2. **Repeat every file under 60 minutes.** Rejected: a short race from A to B is not a lap.
3. **Stop in the middle of a lap when the time is up.** Rejected: the workout would end without the finish.
