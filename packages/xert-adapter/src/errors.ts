export class XertError extends Error {
  readonly status: number;
  readonly retryAfterSeconds?: number;
  readonly body?: unknown;

  constructor(message: string, status: number, body?: unknown, retryAfterSeconds?: number) {
    super(message);
    this.name = "XertError";
    this.status = status;
    this.body = body;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
