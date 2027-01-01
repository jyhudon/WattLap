/**
 * @wattlap/trainer
 *
 * Rides a finished WattLap workout on a smart trainer in slope mode: automatic gears,
 * ride log and FIT file. Reads the workout and never changes it.
 */
export * from "./ftms.js";
export { fitFile } from "./fit-file.js";
export * from "./live-ride.js";
export { plannedStrain } from "./ride-log.js";
export type { RideSecond, Strain } from "./ride-log.js";
export { DEFAULT_CADENCE } from "./shifter.js";
export type { CadenceRange } from "./shifter.js";
