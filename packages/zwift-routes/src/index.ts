/**
 * @wattlap/zwift-routes
 *
 * Turns an imported Zwift route into a workout for the whole route, tied to
 * kilometres. Calls WattLap's engine and race story, and changes neither.
 */
export { generateRouteWorkout, DEFAULT_SYSTEM_WEIGHT_KG } from "./generate.js";
export { guide, LiveReserve, Odometer, RouteRide } from "./guide.js";
export type { Guidance, Reading, RideView } from "./guide.js";
export type * from "./types.js";
