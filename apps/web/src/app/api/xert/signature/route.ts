import { NextResponse } from "next/server";
import {
  fetchClientCredentialsToken,
  XertClient,
  XertError,
} from "@wattlap/xert-adapter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface Body {
  clientKey?: unknown;
  clientSecret?: unknown;
}

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const clientKey = typeof body.clientKey === "string" ? body.clientKey.trim() : "";
  const clientSecret = typeof body.clientSecret === "string" ? body.clientSecret.trim() : "";

  if (!clientKey || !clientSecret) {
    return NextResponse.json(
      { error: "clientKey and clientSecret are required" },
      { status: 400 },
    );
  }
  if (!clientKey.startsWith("xk_") || !clientSecret.startsWith("xs_")) {
    return NextResponse.json(
      { error: "Expected clientKey to start with xk_ and clientSecret with xs_" },
      { status: 400 },
    );
  }

  try {
    const token = await fetchClientCredentialsToken({ clientKey, clientSecret });
    const client = new XertClient(token);
    const signature = await client.getSignature();
    return NextResponse.json({ signature });
  } catch (err) {
    if (err instanceof XertError) {
      return NextResponse.json(
        {
          error: err.message,
          xertStatus: err.status,
          xertBody: err.body,
        },
        { status: err.status === 401 || err.status === 403 ? err.status : 502 },
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 },
    );
  }
}
