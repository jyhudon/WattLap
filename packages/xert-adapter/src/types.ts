export interface XertCredentials {
  clientKey: string;
  clientSecret: string;
}

export interface XertToken {
  accessToken: string;
  tokenType: string;
  expiresAt: number;
  scope: string;
}

/** Raw user payload from GET /oauth/v2/user. Fields we actually read. */
export interface XertUser {
  name?: string;
  first_name?: string;
  last_name?: string;
  ftp: number;
  ltp?: number;
  hie: number;
  pp: number;
}

/**
 * Raw training-info payload from GET /oauth/v2/training_info.
 * Personal-key tokens can call this endpoint; /oauth/v2/user is scope-gated.
 */
export interface XertTrainingInfo {
  weight?: number;
  signature: {
    ftp: number;
    ltp?: number;
    hie: number;
    pp: number;
  };
  status?: string;
  tl?: number;
  name?: string;
}

/** WattLap-shaped signature: HIE in kJ to match AthleteProfile. */
export interface WattLapSignature {
  name: string;
  PP: number;
  HIE: number;
  CP: number;
  LTP?: number;
}

/** Response from POST /oauth/v2/workouts/import. */
export interface XertImportedWorkout {
  path: string;
  name?: string;
  description?: string;
  duration?: number;
  xss?: number;
  difficulty?: number;
  focus?: string;
  intervals_not_imported?: number;
}

export interface XertApiError extends Error {
  status: number;
  retryAfterSeconds?: number;
  body?: unknown;
}

export interface XertClientOptions {
  baseUrl?: string;
  tokenUrl?: string;
  fetchImpl?: typeof fetch;
}
