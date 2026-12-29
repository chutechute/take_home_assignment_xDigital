import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

/** An error that should be sent to the client with a specific HTTP status. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Turns thrown errors into JSON responses: { error: "..." }. */
// Client errors are logged as warnings with the reason; anything else is a bug, logged as
// an error with its stack trace. The client never sees internal details of a 500.
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let status = 500;
  let message = "An unexpected error occurred. Please try again later.";
  if (err instanceof HttpError) {
    status = err.status;
    message = err.message;
  } else if (err instanceof ZodError) {
    status = 400;
    message = err.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
  } else if (err?.type === "entity.parse.failed" || err?.type === "entity.too.large") {
    status = 400;
    message =
      err.type === "entity.too.large" ? "The request is too large." : "The request body is not valid JSON.";
  } else if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500) {
    // Other client errors raised by Express or its body parser, such as a malformed URL or
    // an unsupported charset. They are the client's mistake, so they are not reported as 500.
    status = err.status;
    message = "The request could not be processed. Please check the URL and the request body.";
  }

  if (status === 500) req.log.error({ err }, "Unhandled error");
  else req.log.warn({ status, reason: message }, "Request rejected");
  res.status(status).json({ error: message });
};

/** Parses a route id like "/tasks/:id", or throws 400. */
export function parseId(value: string): number {
  const id = Number(value);
  // 2147483647 is the largest id PostgreSQL's INTEGER can hold.
  if (!/^\d+$/.test(value) || !Number.isInteger(id) || id <= 0 || id > 2_147_483_647)
    throw new HttpError(400, `Invalid ID: ${value}.`);
  return id;
}
