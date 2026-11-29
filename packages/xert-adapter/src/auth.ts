import type { XertCredentials, XertToken, XertClientOptions } from "./types.js";
import { XertError } from "./errors.js";

const DEFAULT_TOKEN_URL = "https://www.xertonline.com/oauth/token";

/**
 * Exchange a personal client key + secret for an access token via the
 * client_credentials grant. Xert supports HTTP Basic auth for the key pair;
 * we use that form.
 *
 * Verbatim from the Xert API docs:
 *   curl -u your_client_key:your_client_secret -X POST
 *        "https://www.xertonline.com/oauth/token"
 *        -d 'grant_type=client_credentials'
 *
 * The token is tied to the key owner's account and is valid for 7 days.
 * No refresh token is issued; callers re-exchange when expired.
 */
export async function fetchClientCredentialsToken(
  credentials: XertCredentials,
  options: XertClientOptions = {},
): Promise<XertToken> {
  const tokenUrl = options.tokenUrl ?? DEFAULT_TOKEN_URL;
  const fetchImpl = options.fetchImpl ?? fetch;

  const basic = encodeBasic(credentials.clientKey, credentials.clientSecret);

  const response = await fetchImpl(tokenUrl, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: "grant_type=client_credentials",
  });

  if (!response.ok) {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = await response.text().catch(() => undefined);
    }
    throw new XertError(
      `Xert token exchange failed (${response.status})`,
      response.status,
      body,
    );
  }

  const payload = (await response.json()) as {
    access_token: string;
    token_type: string;
    expires_in: number;
    scope: string;
  };

  return {
    accessToken: payload.access_token,
    tokenType: payload.token_type,
    expiresAt: Date.now() + payload.expires_in * 1000,
    scope: payload.scope,
  };
}

function encodeBasic(user: string, pass: string): string {
  const raw = `${user}:${pass}`;
  if (typeof Buffer !== "undefined") {
    return Buffer.from(raw, "utf-8").toString("base64");
  }
  return btoa(raw);
}
