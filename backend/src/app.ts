import express from "express";
import { rateLimit } from "express-rate-limit";
import type { Db } from "./db/pool.js";
import { errorHandler } from "./errors.js";
import { httpLogger } from "./logger.js";
import type { SkillClassifier } from "./llm.js";
import { developersRouter } from "./routes/developers.js";
import { skillsRouter } from "./routes/skills.js";
import { tasksRouter } from "./routes/tasks.js";

export interface AppOptions {
  /** Most requests that may call the LLM (creating tasks or subtasks, or an edit that asks
   *  the AI to pick skills) one client (IP address) can make per minute. */
  createLimitPerMinute?: number;
}

/**
 * Builds the Express app without starting it. The database and the LLM are passed in,
 * so tests can use a test database and a fake LLM.
 */
export function createApp(db: Db, classify?: SkillClassifier, options: AppOptions = {}) {
  const app = express();
  // nginx sits in front and adds the browser's address in X-Forwarded-For. Trusting one
  // proxy hop makes req.ip that address, so the rate limit counts each user, not nginx.
  app.set("trust proxy", 1);
  app.use(httpLogger); // logs every request with an id (see logger.ts)
  app.use(express.json({ limit: "100kb" }));

  // Guardrail against flooding: these requests may call the LLM, whose free plan allows
  // about 10 requests a minute in total, so one client can't use it all up. Edits only count
  // when they ask the AI to pick skills (an empty skillIds list), so moving tasks between
  // statuses is never limited.
  const llmLimiter = rateLimit({
    windowMs: 60_000,
    limit: options.createLimitPerMinute ?? 10,
    standardHeaders: "draft-8", // tells clients when they can retry
    legacyHeaders: false,
    handler: (req, res) => {
      req.log.warn({ ip: req.ip }, "Rate limit reached: request refused");
      res.status(429).json({
        error:
          "Too many tasks have been created or edited in a short time. Please wait a minute and try again.",
      });
    },
  });
  app.post("/api/tasks", llmLimiter);
  app.post("/api/tasks/:id/subtasks", llmLimiter);
  app.patch("/api/tasks/:id", (req, res, next) => {
    const asksAi = Array.isArray(req.body?.skillIds) && req.body.skillIds.length === 0;
    return asksAi ? llmLimiter(req, res, next) : next();
  });

  // Reports OK only when the database answers too, so Docker doesn't start the frontend
  // against a backend that can't reach its data.
  app.get("/api/health", async (_req, res) => {
    try {
      await db.query("SELECT 1");
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false, error: "The database is not reachable." });
    }
  });
  app.use("/api/tasks", tasksRouter(db, classify));
  app.use("/api/developers", developersRouter(db));
  app.use("/api/skills", skillsRouter(db));

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });
  app.use(errorHandler);
  return app;
}
