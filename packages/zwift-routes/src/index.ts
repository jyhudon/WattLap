/**
 * @wattlap/zwift-routes
 *
 * Turns an imported Zwift route into a workout for the whole route, tied to
 * kilometres. Calls WattLap's engine and race story, and changes neither.
 */
export { generateRouteWorkout, DEFAULT_SYSTEM_WEIGHT_KG } from "./generate.js";
export { guide, LiveReserve, Odometer, RouteRide } from "./guide.js";
export type { EffortAhead, Guidance, Reading, RideView } from "./guide.js";
export type * from "./types.js";
export { LiveRace } from "./live-race.js";
export type { RaceEvent, RaceNow, RacePhase } from "./live-race.js";
export { raceLine } from "./race-line.js";
export type { RaceGroup, RaceLine } from "./race-line.js";
export { RouteRadio } from "./radio.js";
export type { RadioKind, RadioMessage, RadioOptions } from "./radio.js";
export { allRouteLines, courseLines } from "./phrases.js";
