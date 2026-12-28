import { randomUUID } from "node:crypto";
import { pino } from "pino";
import { pinoHttp } from "pino-http";

/**
 * One structured (JSON) logger for the whole backend.
 * - LOG_LEVEL controls detail: debug, info (default), warn, error, or silent (used by tests).
 * - LOG_PRETTY=true prints readable coloured lines for local development.
 * - `redact` blanks out secrets if they are ever passed to the logger by mistake,
 *   so the Gemini API key and auth headers can't end up in the logs.
 */
export const REDACT = {
  paths: [
    "apiKey",
    "*.apiKey",
    "GEMINI_API_KEY",
    'req.headers["x-goog-api-key"]',
    "req.headers.authorization",
    "req.headers.cookie",
  ],
  censor: "[REDACTED]",
};

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: REDACT,
  transport: process.env.LOG_PRETTY === "true" ? { target: "pino-pretty" } : undefined,
});

/**
 * Logs every HTTP request once it finishes (method, URL, status, time taken), and gives each
 * request an id. The id is sent back in the X-Request-Id header and attached to every log
 * line written with `req.log`, so one request's logs can be found together.
 */
export const httpLogger = pinoHttp({
  logger,
  // The Docker health check calls /api/health every few seconds; don't fill the logs with it.
  autoLogging: { ignore: (req) => req.url === "/api/health" },
  genReqId: (req, res) => {
    const incoming = req.headers["x-request-id"];
    const id = typeof incoming === "string" && incoming.length <= 100 ? incoming : randomUUID();
    res.setHeader("X-Request-Id", id);
    return id;
  },
  // 4xx are the client's mistake (warn); 5xx are ours (error).
  customLogLevel: (_req, res, err) =>
    err || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
  serializers: {
    req: (req) => ({ id: req.id, method: req.method, url: req.url }),
    res: (res) => ({ statusCode: res.statusCode }),
  },
});
