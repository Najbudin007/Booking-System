// Thrown by feature code for an expected failure. The error handler in app.ts sends
// `status` with `{ error: message }`, so feature code never has to touch `res`.
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
