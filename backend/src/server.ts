import { createApp } from "./app.js";
import { createPool, migrate } from "./db/pool.js";
import { createGeminiClassifier } from "./llm.js";
import { logger } from "./logger.js";

const PORT = Number(process.env.PORT ?? 8000);
const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/taskapp";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";

// Log crashes before the process exits, so they can be debugged.
process.on("unhandledRejection", (err) => {
  logger.fatal({ err }, "Unhandled promise rejection");
  process.exit(1);
});

const db = createPool(DATABASE_URL);
db.on("error", (err) => logger.error({ err }, "Idle database connection failed"));
try {
  await migrate(db);
  logger.info("Database ready");
} catch (err) {
  logger.fatal({ err }, "Could not set up the database. Is PostgreSQL running and DATABASE_URL correct?");
  process.exit(1);
}

// Never log the key itself, only whether one is set.
if (GEMINI_API_KEY) {
  logger.info({ model: GEMINI_MODEL }, "LLM skill identification enabled");
} else {
  logger.warn("GEMINI_API_KEY is not set: tasks created without skills will stay without skills");
}
const classify = GEMINI_API_KEY ? createGeminiClassifier(GEMINI_API_KEY, GEMINI_MODEL) : undefined;

const server = createApp(db, classify).listen(PORT, () => {
  logger.info({ port: PORT }, "API listening");
});

// Graceful shutdown: `docker compose stop` sends SIGTERM. Finish open requests, then close
// the database pool, so no request is cut off halfway.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    logger.info({ signal }, "Shutting down");
    server.close(async () => {
      await db.end();
      process.exit(0);
    });
  });
}
