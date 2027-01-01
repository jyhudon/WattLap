# WattLap plays its own workouts on a smart trainer, in slope mode

**Date:** 2027-01-01
**Status:** Accepted
**Deciders:** Jean-Yves
**Tags:** player, trainer, radio

## Context

Workouts were exported and ridden in another app, with the course view running beside it. Jean-Yves wants to ride them in WattLap, with the race radio as the cornerstone, and Zwift open at the same time if he likes. Four rides on a KICKR v6 with a test page settled how it should feel.

## Decision

- **Slope mode, never ERG.** The legs make the watts. WattLap sends the course's slope and shows the target.
- **Races move by planned time.** The clock waits when the rider stops pedalling for 8 seconds or the connection is lost, and goes on with the pedals. Zwift routes stay as they are: by distance, with Zwift controlling the trainer.
- **Automatic shifting** around the rider's own cadence range (75 to 90 rpm unless changed), about 7 rpm lower on climbs of 6% and more. Inside the range nothing moves. The gear glides and is made with the slope sent, because the bike stays in one real gear.
- **New package `packages/trainer`**: gears, road, ride log, FIT file, Bluetooth messages. No screen, no Bluetooth connection, so all of it is tested with simulated riders. The screen and the connection are in `apps/web/src/modules/player`.
- **The radio stays a separate part.** The player calls `say`, `prepare`, `stop` and `effortEnding` (10 seconds before the end of an effort planned above 110% of threshold, only when the rider is doing at least 80% of it).
- **The engine, Architect and Optimizer are not changed.** Ridden XSS and MPA use the engine's own functions.

## Consequences

- Needs Chrome or Edge, on localhost or https.
- Planned XSS in the player counts the seconds of the workout. The workout page shows 5 to 10% more, because its total also counts work that never reaches the timeline.

## Alternatives considered

1. **ERG mode.** Rejected by Jean-Yves. It also adds resistance when a tired rider slows down.
2. **Shifting with the Zwift Click.** Only the right-hand one works outside Zwift.
