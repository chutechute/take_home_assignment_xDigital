# Engineering practices and logging

[← Back to the README](../README.md)

Each item below can be seen in the code.

- **Type safety end to end:** TypeScript in `strict` mode on both sides. Request bodies are validated at runtime with zod, so the API never trusts the client.
- **Separation of concerns:** `server.ts` reads config and starts the server; `app.ts` only builds the app; routes, database, LLM client, logging and error handling each have their own module. The frontend keeps all HTTP calls in `api.ts` and business helpers in `taskRules.ts`.
- **Dependency injection for testability:** the database pool and the LLM classifier are passed into `createApp()`, so tests use a test database and a fake LLM.
- **Business rules enforced on the server:** the UI also hides invalid choices, but the backend is the source of truth.
- **Database integrity:** foreign keys, a `CHECK` constraint on status, unique names, a transaction around creating a task tree (all or nothing), and an index on `parent_id`.
- **Security basics:** parameterised SQL (`$1`) everywhere against SQL injection, React's escaping against XSS, a per-client rate limit, input length and size limits, secrets only from environment variables (`.env` is git-ignored, `.env.example` documents them), and the backend container runs as a non-root user.
- **Consistent errors:** one error handler returns `{ "error": "..." }` with meaningful status codes (400, 404, 422, 429, 503, 500) and never leaks internal details.
- **Observability:** structured logs with request ids (see [Logging](#logging) below).
- **Concurrency safety:** business rules are checked inside the transaction after row locks, so simultaneous requests can't break them (tested).
- **Resilience:** LLM timeout and fallback, database health checks in Docker Compose, the frontend waits for a healthy backend, and graceful shutdown on `SIGTERM`.
- **Automated tests:** 80 backend and 56 frontend tests (integration, unit and component).
- **Code quality tooling:** oxlint for linting, Prettier for formatting (`.editorconfig` too), and `tsc` for type checks, with `npm run lint`, `format:check` and `typecheck` scripts.
- **Continuous integration:** `.github/workflows/ci.yml` runs lint, format check, type check and tests (with a PostgreSQL service) on every push and pull request.
- **Small, reproducible containers:** multi-stage Docker builds, `npm ci` from lock files, dependency install cached before the code is copied.
- **Git history:** small commits, each with one purpose.
- **Documentation:** the [README](../README.md), a [system design diagram](system-design.svg), and comments that explain _why_ in the code.

## Logging

The backend writes **structured JSON logs** with [pino](https://getpino.io), one line per event, so they can be searched and filtered (e.g. by `docker compose logs backend`). Set `LOG_PRETTY=true` for readable lines locally.

- **Every request** is logged when it finishes: method, URL, status code and time taken. 4xx are logged as `warn`, 5xx as `error`.
- **Request ids:** each request gets an id (or reuses the caller's `X-Request-Id`). It's returned in the `X-Request-Id` response header and included in every log line for that request, so all logs of one request can be found together.
- **LLM calls:** each one is logged with the task title (first 80 characters), the skills returned and how long it took; failures are logged as warnings with the error.
- **Business events:** tasks created (ids and how many), updated (what changed) and deleted (with how many subtasks). Rejected requests are logged with the reason, e.g. `Alice cannot be assigned to this task. Missing required skill(s): Backend.`, and suspected attacks are logged as `Possible LLM attack: request refused` or `Hidden characters in title: request refused` with the titles, and rate-limited requests as `Rate limit reached` with the client address.
- **Errors:** unexpected errors are logged with their stack trace; the client only gets `An unexpected error occurred. Please try again later.` Start-up failures (e.g. the database is unreachable) and unhandled promise rejections are logged before the process exits.
- **No secrets:** the Groq key is never passed to the logger (start-up only logs whether it is set and which model), and pino's `redact` option blanks `apiKey`, `GROQ_API_KEY`, `authorization` and cookie fields if they ever are. A test checks this.

---
