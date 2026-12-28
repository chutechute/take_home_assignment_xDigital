import express from "express";
import type { Db } from "./db/pool.js";
import { errorHandler } from "./errors.js";
import { httpLogger } from "./logger.js";
import type { SkillClassifier } from "./llm.js";
import { developersRouter } from "./routes/developers.js";
import { skillsRouter } from "./routes/skills.js";
import { tasksRouter } from "./routes/tasks.js";

/**
 * Builds the Express app without starting it. The database and the LLM are passed in,
 * so tests can use a test database and a fake LLM.
 */
export function createApp(db: Db, classify?: SkillClassifier) {
  const app = express();
  app.use(httpLogger); // logs every request with an id (see logger.ts)
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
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
