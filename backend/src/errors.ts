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
  }

  if (status === 500) req.log.error({ err }, "Unhandled error");
  else req.log.warn({ status, reason: message }, "Request rejected");
  res.status(status).json({ error: message });
};

/** Parses a route id like "/tasks/:id", or throws 400. */
export function parseId(value: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, `Invalid ID: ${value}.`);
  return id;
}
