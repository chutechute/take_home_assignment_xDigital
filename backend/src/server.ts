import { createApp } from "./app.js";
import { createPool, migrate } from "./db/pool.js";
import { createGeminiClassifier } from "./llm.js";

const PORT = Number(process.env.PORT ?? 8000);
const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/taskapp";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";

const db = createPool(DATABASE_URL);
await migrate(db);

if (!GEMINI_API_KEY) {
  console.warn("GEMINI_API_KEY is not set: tasks created without skills will stay without skills.");
}
const classify = GEMINI_API_KEY ? createGeminiClassifier(GEMINI_API_KEY, GEMINI_MODEL) : undefined;

createApp(db, classify).listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
});
