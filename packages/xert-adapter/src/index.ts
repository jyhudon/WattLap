export { fetchClientCredentialsToken } from "./auth.js";
export {
  XertClient,
  mapUserToSignature,
  mapTrainingInfoToSignature,
} from "./client.js";
export { XertError } from "./errors.js";
export type {
  XertCredentials,
  XertToken,
  XertUser,
  XertTrainingInfo,
  XertImportedWorkout,
  WattLapSignature,
  XertClientOptions,
} from "./types.js";
