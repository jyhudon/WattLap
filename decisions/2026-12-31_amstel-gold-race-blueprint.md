# Amstel Gold Race built in from the real 2024 route

**Date:** 2026-12-31
**Status:** Accepted
**Tags:** blueprint, race data, amstel-gold-race

## Context

`references/blueprints/amstel-gold-race-2024.json` loads and generates workouts, but it does not follow the 2024 men's course. Kruisberg and Eyserbosweg are at km 52-63 (real: km 213-216), the Keutenberg at km 165 (real: km 225), the Cauberg is climbed three times (real: twice), the final Geulhemmerberg and Bemelerberg are missing, and Pogačar is named as the 2024 winner (real: Tom Pidcock).

## Decision

Ship a corrected blueprint as `packages/core/src/blueprints/data/amstel-gold-race.json`. The original stays in `references/` unchanged. Its focus durations, baseline IF values and neutral start are carried over. Engine, Architect and Optimizer are not changed.

- 25 of the 33 official climbs are included. Eight minor ones are left out so that short workouts keep the important ones: Korenweg, Nijswillerweg, Rijksweg N278, Gemmenich, Plettenberg, Eyserweg, Sibbergrubbe, Keerderberg.
- The Keutenberg opens the last sector. At the end of the sector before it, the Optimizer often ran out of time and dropped it.
- Climb minutes and intensities are estimates from length and gradient, not measured power data.

## Sources

- Route order and km: tour-magazin.de 2024 route, official 2024 route description (PDF), cyclingnews.com
- Length and gradient: plataformarecorridosciclistas.org, bicycling.nl, wielerflits.nl
- Distance, time, elevation: procyclingstats.com (253.6 km, 5:58:17, 3290 m)

## Alternatives considered

1. **Register the original file as it is.** Rejected: the climbs come in the wrong order and the finale is not the real one.
2. **Include all 33 climbs.** Rejected: the Keutenberg and the finish were often dropped for lack of time.
