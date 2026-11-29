import type {
  XertClientOptions,
  XertToken,
  XertUser,
  XertTrainingInfo,
  XertImportedWorkout,
  WattLapSignature,
} from "./types.js";
import { XertError } from "./errors.js";

const DEFAULT_BASE_URL = "https://www.xertonline.com";

export class XertClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly token: XertToken;

  constructor(token: XertToken, options: XertClientOptions = {}) {
    this.token = token;
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  /**
   * GET /oauth/v2/user — fitness signature + profile.
   * Requires `profile` scope. Personal-key tokens (basic scope) will get 403;
   * use getTrainingInfo() / getSignature() instead.
   */
  async getUser(): Promise<XertUser> {
    return this.request<XertUser>("/oauth/v2/user", { method: "GET" });
  }

  /**
   * GET /oauth/v2/training_info — current fitness signature, weight, status.
   * This endpoint is on the personal-key allow-list.
   */
  async getTrainingInfo(): Promise<XertTrainingInfo> {
    return this.request<XertTrainingInfo>("/oauth/v2/training_info", {
      method: "GET",
    });
  }

  /** Signature mapped into WattLap's AthleteProfile shape (HIE in kJ). */
  async getSignature(): Promise<WattLapSignature> {
    const info = await this.getTrainingInfo();
    return mapTrainingInfoToSignature(info);
  }

  /**
   * POST /oauth/v2/workouts/import — upload a ZWO workout.
   *
   * The `zwo` form field holds the XML as a string (up to 100,000 bytes).
   * An optional `name` (<=100 chars) overrides the workout's own name.
   * Supply an idempotency key to avoid duplicate imports on retry.
   *
   * Personal-key tokens can call this; the docs list workouts/import on the
   * allow-list. Partner apps need `plan:write` scope.
   */
  async importWorkout(
    zwo: string,
    options: { name?: string; idempotencyKey?: string } = {},
  ): Promise<XertImportedWorkout> {
    if (zwo.length > 100_000) {
      throw new XertError(
        `ZWO exceeds Xert's 100,000-byte limit (got ${zwo.length})`,
        413,
      );
    }
    const params = new URLSearchParams();
    params.set("zwo", zwo);
    if (options.name) params.set("name", options.name.slice(0, 100));

    return this.request<XertImportedWorkout>("/oauth/v2/workouts/import", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        ...(options.idempotencyKey
          ? { "Idempotency-Key": options.idempotencyKey }
          : {}),
      },
      body: params.toString(),
    });
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const response = await this.fetchImpl(url, {
      ...init,
      headers: {
        Authorization: `${this.token.tokenType || "Bearer"} ${this.token.accessToken}`,
        Accept: "application/json",
        ...(init.headers ?? {}),
      },
    });

    if (!response.ok) {
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = await response.text().catch(() => undefined);
      }
      const retryAfter = response.headers.get("Retry-After");
      throw new XertError(
        `Xert API ${init.method ?? "GET"} ${path} failed (${response.status})`,
        response.status,
        body,
        retryAfter ? Number(retryAfter) : undefined,
      );
    }

    return (await response.json()) as T;
  }
}

/**
 * Xert v2 reports HIE in kJ (confirmed by Xert's 2.0 changelog).
 * WattLap's AthleteProfile also stores HIE in kJ at the UI boundary.
 */
export function mapUserToSignature(user: XertUser): WattLapSignature {
  const name =
    user.name ??
    [user.first_name, user.last_name].filter(Boolean).join(" ").trim();
  return {
    name: name || "",
    PP: user.pp,
    HIE: user.hie,
    CP: user.ftp,
    LTP: user.ltp,
  };
}

export function mapTrainingInfoToSignature(
  info: XertTrainingInfo,
): WattLapSignature {
  return {
    name: info.name ?? "",
    PP: info.signature.pp,
    HIE: info.signature.hie,
    CP: info.signature.ftp,
    LTP: info.signature.ltp,
  };
}
