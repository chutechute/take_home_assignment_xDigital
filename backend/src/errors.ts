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
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
  } else if (err instanceof ZodError) {
    const message = err.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
    res.status(400).json({ error: message });
  } else if (err?.type === "entity.parse.failed") {
    res.status(400).json({ error: "Request body is not valid JSON" });
  } else {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
};

/** Parses a route id like "/tasks/:id", or throws 400. */
export function parseId(value: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, `Invalid id: ${value}`);
  return id;
}
