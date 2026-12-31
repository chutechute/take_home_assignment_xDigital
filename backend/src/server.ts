import { createApp } from "./app.js";
import { createPool, migrate } from "./db/pool.js";
import { createGroqClassifier } from "./llm.js";
import { logger } from "./logger.js";

const PORT = Number(process.env.PORT ?? 8000);
const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/taskapp";
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_MODEL = process.env.GROQ_MODEL ?? "openai/gpt-oss-20b";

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
if (GROQ_API_KEY) {
  logger.info({ model: GROQ_MODEL }, "LLM skill identification enabled");
} else {
  logger.warn(
    'GROQ_API_KEY is not set: tasks created without skills are saved as "Needs skills" for someone to pick',
  );
}
const classify = GROQ_API_KEY ? createGroqClassifier(GROQ_API_KEY, GROQ_MODEL) : undefined;

// A wrong value would quietly turn the rate limit off, so stop with a clear message instead.
const CREATE_LIMIT_PER_MINUTE = Number(process.env.CREATE_LIMIT_PER_MINUTE || 10);
if (!Number.isInteger(CREATE_LIMIT_PER_MINUTE) || CREATE_LIMIT_PER_MINUTE < 1) {
  logger.fatal(
    { value: process.env.CREATE_LIMIT_PER_MINUTE },
    "CREATE_LIMIT_PER_MINUTE must be a whole number of 1 or more",
  );
  process.exit(1);
}

const server = createApp(db, classify, { createLimitPerMinute: CREATE_LIMIT_PER_MINUTE }).listen(PORT, () => {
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
