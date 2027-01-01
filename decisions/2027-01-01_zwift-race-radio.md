# Live race radio on Zwift routes, and radio inside course files

**Date:** 2027-01-01
**Status:** Accepted

## Context

On a Zwift route the radio told a race that was fixed before the start, a few messages per hour, partly in the browser's robotic voice. Jean-Yves wants a steady flow about the efforts, the terrain and the race, with gaps that react to how he rides. Pro races keep their race facts. He also wants a course file to come with its own radio.

## Decision

- **Live race** (`packages/zwift-routes/src/live-race.ts`): the plan gives the race its shape. Riding the targets follows it. Power under the target costs seconds, a little over wins some, and nothing is lost on a descent. `RouteRadio.situation` gives the phase and the gaps to any screen.
- **Live radio** (`radio.ts`): four sources want to talk, the road, the workout, the way you ride and the race. What can't wait goes first, a silence is filled after about 40 to 80 seconds, and the air is kept free for the shout at the end of an effort above 110%.
- **Recorded once:** `phrases.ts` holds sentences that fit every route. Nothing is recorded when a workout is generated.
- **Recorded with the course:** a course file has an optional `radio` part, the same for pro races and Zwift routes. `other_ways` gives other wordings of its texts, and `clips` holds one MP3 for each sentence that only this course needs. `tools/radio-voice/record-course.py` makes them.
- **Without recordings** a course file works as before. On a Zwift route its own lines are then shown but not spoken, and everything else is spoken. A pro race uses the browser's voice for its notes.
- **Memory:** the browser remembers what was said on the last rides, and the next ride starts with other sentences.
- **Race situation screen** (`race-situation.tsx`, `race-line.ts`): replaces the close view of the course, which repeats what Zwift shows. It draws the same live race the radio talks about on one line, the reserve above threshold, and a countdown to the next effort. The small window over Zwift shows the line and the reserve too. The thin strip with the whole route stays, because it shows the targets to come.
- Gravel is not in Zwift's route data. It is only added from a published source that gives the place.

## Consequences

- Simulated rides of a 68 km route: a message every 38 seconds on average, and about 27% of the messages come back on the next ride.
- Recordings are stored in the browser's IndexedDB, because the storage that holds the courses is too small.
- The core, the targets and the built-in races are unchanged.
