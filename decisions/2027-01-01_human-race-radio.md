# Race radio with a human voice and many more lines

**Date:** 2027-01-01
**Status:** Accepted

## Context

The race radio is the cornerstone of the workout player. The voice sounded robotic, about 67% of the messages came back in the next ride of the same race, and hard efforts ended in silence.

## Decision

- **Voice:** one race director with a French accent, chosen by Jean-Yves from four samples. Made with Qwen3-TTS (Apache 2.0), which allows public use and selling. The voice is invented and copies no real person.
- **Mood:** every line is recorded calm, as an attack, as a shout or with joy.
- **Lines:** each course note has three more versions with the same meaning, and the race story has longer lists. The race file stays as it is.
- **Shouts:** ten seconds before the end of a planned effort above 110% of threshold, the director shouts ("Allez, allez, allez!"). 30 shouts, none repeated before its list is used up. English, with French shouts.

## Consequences

- About 28% of the messages come back in the next ride of the same race.
- 1,500 director clips, 19 MB in all with the commentator. Recording them again takes one to two hours without a graphics card.
- The core, the race files and the power targets are unchanged.
- Race files of the rider's own still use the browser's voice for their notes.
