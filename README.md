# Task Assignment App

[![CI](https://github.com/chutechute/take_home_assignment_xDigital/actions/workflows/ci.yml/badge.svg)](https://github.com/chutechute/take_home_assignment_xDigital/actions/workflows/ci.yml)

A full-stack app for creating tasks (with nested subtasks), assigning them to developers who have the right skills, and tracking their status. Skills that the user doesn't pick are identified automatically by an LLM (on Groq).

![Task list: summary cards, filters, and tasks with their skills, status and assignee](docs/screenshots/task-list.png)

| Layer     | Technology                                                      |
| --------- | --------------------------------------------------------------- |
| Frontend  | React 19 + TypeScript, built with Vite, served by nginx         |
| Backend   | Node.js + Express 5 + TypeScript                                |
| Database  | PostgreSQL 17                                                   |
| LLM       | `openai/gpt-oss-20b` on the Groq API (strict structured output) |
| Runs with | Docker Compose                                                  |
| Quality   | 137 automated tests, lint, format and type checks in CI         |

## Contents

- [Quick start (Docker)](#quick-start-docker)
- [How the brief is covered](#how-the-brief-is-covered)
- [Configuration](#configuration) · [Troubleshooting](#troubleshooting)
- [Running without Docker](#running-without-docker-for-development) · [Tests](#tests)
- [System design](#system-design): [request flow](#how-a-request-flows), [architecture](#architecture), [database](#database-schema), [business rules](#business-rules-enforced-in-the-backend), [LLM](#llm-skill-identification-part-5), [guardrails](#llm-guardrails)
- [Logging](#logging) · [API](#api) · [Frontend](#frontend)
- [Coding practices](#coding-practices) · [Libraries and why](#libraries-and-why)
- Deeper docs: [testing](docs/testing.md) · [guardrails](docs/guardrails.md) · [frontend](docs/frontend.md) · [engineering practices and logging](docs/engineering.md)
- [Assumptions](#assumptions) · [What I would add with more time](#what-i-would-add-with-more-time) · [Project structure](#project-structure)

---

## Quick start (Docker)

You need Docker Desktop (or Docker Engine with the Compose plugin).

```bash
git clone https://github.com/chutechute/take_home_assignment_xDigital.git
cd take_home_assignment_xDigital
cp .env.example .env          # then put your Groq API key in .env
docker compose up --build
```

Then open **http://localhost:3000**.

| Service  | URL                              | What it is                                    |
| -------- | -------------------------------- | --------------------------------------------- |
| frontend | http://localhost:3000            | The React app (nginx also proxies `/api`)     |
| backend  | http://localhost:3000/api/health | The REST API, reached through nginx           |
| db       | (internal only)                  | PostgreSQL; data kept in the `db-data` volume |

The backend's port 8000 is only open inside Docker's network, so the only way in is through nginx. That way nobody can call the backend directly with a fake `X-Forwarded-For` header to get around the rate limit.

The backend creates the tables and seeds the developers and skills on start-up, so there is nothing else to set up. To start again with an empty database: `docker compose down -v`.

## How the brief is covered

| Part            | Requirement                                                                       | Where it's done                                                                                            |
| --------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 1. Database     | Developers, tasks and skills; tasks only go to developers with the skills         | [Schema](#database-schema) in `backend/src/db/schema.ts`; the rule in `routes/tasks.ts`                    |
|                 | Seed Alice, Bob, Carol, Dave and their skills                                     | `SEED_SQL` in `schema.ts`, run on every start-up (idempotent)                                              |
| 2. Backend API  | Create and read tasks; assign by skill; change status; read developers and skills | [API](#api): `routes/tasks.ts`, `developers.ts`, `skills.ts`                                               |
| 3. Frontend     | SPA with a Task List page (assign, change status) and a Task Creation page        | [Frontend](#frontend): `TaskListPage.tsx`, `CreateTaskPage.tsx`                                            |
| 4. Subtasks     | Subtasks with the same properties, nested to any depth                            | `parent_id` on `tasks`; recursive `TaskFormNode` and `TaskRow` components                                  |
|                 | A task can be Done only when all its subtasks are Done                            | [Business rules](#business-rules-enforced-in-the-backend), checked under row locks                         |
| 5. LLM skills   | Tasks and subtasks without skills get them from an LLM, automatically             | [LLM skill identification](#llm-skill-identification-part-5): `llm.ts`, with [guardrails](#llm-guardrails) |
| 6. Containers   | Whole solution runs with `docker compose`                                         | `docker-compose.yml`, multi-stage `Dockerfile`s, health checks                                             |
| 7. Deliverables | Public repo with a README on setup, system design, API and libraries              | This README: [system design](#system-design), [API](#api), [libraries](#libraries-and-why)                 |

Beyond the brief: editing and deleting tasks, a board view with drag and drop, search and filters, dark mode, structured logging, rate limiting, CI, and 137 tests.

## Configuration

| Variable                  | Where                | Default                                               | Purpose                                                              |
| ------------------------- | -------------------- | ----------------------------------------------------- | -------------------------------------------------------------------- |
| `GROQ_API_KEY`            | `.env`               | (empty)                                               | Groq API key. Free at https://console.groq.com/keys                  |
| `GROQ_MODEL`              | `.env`               | `openai/gpt-oss-20b`                                  | Which Groq model to use (must support strict structured outputs)     |
| `DATABASE_URL`            | backend env          | `postgres://postgres:postgres@localhost:5432/taskapp` | PostgreSQL connection string                                         |
| `PORT`                    | backend env          | `8000`                                                | API port                                                             |
| `LOG_LEVEL`               | `.env` / backend env | `info`                                                | `debug`, `info`, `warn`, `error` or `silent`                         |
| `LOG_PRETTY`              | backend env          | (off)                                                 | `true` prints readable log lines instead of JSON (local development) |
| `CREATE_LIMIT_PER_MINUTE` | backend env          | `10`                                                  | Most requests that may call the AI one client can make per minute    |

Without `GROQ_API_KEY` the app still works: tasks created without skills are saved, marked **Needs skills**, and can be assigned once someone picks their skills (a warning is logged at start-up). An invalid `CREATE_LIMIT_PER_MINUTE` (not a whole number of 1 or more) stops the backend at start-up with a clear message, instead of quietly turning the rate limit off.

## Troubleshooting

| Symptom                                               | Cause and fix                                                                                                                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `port is already allocated` on start-up               | Something else uses port 3000. Stop it, or change the left side of `"3000:80"` in `docker-compose.yml`.                                                                                     |
| New tasks are saved without skills                    | `GROQ_API_KEY` is missing or wrong in `.env`, or Groq is unreachable. `docker compose logs backend` shows the reason. The list marks them **Needs skills**; pick them with the edit button. |
| `Too many tasks have been created or edited...` (429) | The per-client limit on requests that use the AI. Wait a minute, or raise `CREATE_LIMIT_PER_MINUTE` in `.env` for local testing.                                                            |
| `Unable to process the title...` (422)                | The AI judged the title not to be a real task (for example an instruction to the AI). Reword it, or pick the skills yourself.                                                               |
| Old data after pulling a new version                  | `docker compose down -v` wipes the database volume; the next start re-creates and re-seeds it.                                                                                              |
| The page looks out of date after a rebuild            | Reload once. `index.html` is never cached, so this shouldn't happen; if it does, a hard reload (Cmd/Ctrl + Shift + R) clears it.                                                            |

## Running without Docker (for development)

Needs Node.js 24 (the version Docker and CI use; `.nvmrc` pins it, so `nvm use` picks it) and a local PostgreSQL. Run each part in its own terminal, from the repository root.

```bash
# 1. Database
createdb taskapp

# 2. Backend (http://localhost:8000). The default database address is
#    postgres://postgres:postgres@localhost:5432/taskapp; if your PostgreSQL has no "postgres"
#    user (common with Homebrew), set DATABASE_URL, e.g. postgres://$USER@localhost:5432/taskapp
cd backend && npm install && GROQ_API_KEY=your-key npm run dev

# 3. Frontend (http://localhost:3000, proxies /api to the backend), in a second terminal
cd frontend && npm install && npm run dev
```

## Tests

Run from the repository root. Each block can be pasted as a whole.

```bash
# Backend: needs a PostgreSQL test database (the tests drop and recreate the tables in it).
# With Docker, a throwaway one on port 5432:
docker run -d --name taskapp-test-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=taskapp_test -p 5432:5432 postgres:17-alpine
# or, with a local PostgreSQL: createdb taskapp_test (and set TEST_DATABASE_URL if needed)
(cd backend && npm install && npm run lint && npm run format:check && npm run typecheck && npm test)

# Frontend: no backend needed (fetch is faked)
(cd frontend && npm install && npm run lint && npm run format:check && npm test && npm run build)
```

**137 tests in total**, all run in CI on every push with lint, format and type checks. They cover every route against a real PostgreSQL, the business rules under simultaneous requests, LLM failures and guardrails, and what a user sees and does in the UI. The full breakdown is in [docs/testing.md](docs/testing.md).

---

## System design

### How a request flows

![How a request flows through the Task Assignment app: the browser, nginx, the Express API (guard, validate, AI picks missing skills, code checks the AI, business rules under row locks, save) and PostgreSQL](docs/system-design.svg)

Every step is plain code except step 6, the only place an LLM is called, and only for tasks without skills. Its answer is checked by code in step 7 before anything is saved, and the business rules in step 8 never depend on the AI.

### Architecture

```mermaid
flowchart LR
    user(["Reviewer's browser"])

    subgraph compose["docker compose"]
        direction LR
        subgraph fe["frontend container :3000"]
            nginx["nginx<br/>serves the React SPA<br/>proxies /api"]
        end
        subgraph be["backend container :8000"]
            api["Express API<br/>zod validation<br/>business rules<br/>pino logs"]
        end
        subgraph dbc["db container"]
            pg[("PostgreSQL<br/>tasks, skills,<br/>developers")]
        end
    end

    groq["Groq API<br/>openai/gpt-oss-20b"]

    user -- "pages and /api calls" --> nginx
    nginx -- "/api/*" --> api
    api -- "parameterised SQL" --> pg
    api -- "titles without skills<br/>(one batched call)" --> groq
```

Start order is enforced with health checks: the database must be ready before the backend starts, and the backend must answer `/api/health` before the frontend starts. The Groq key lives only in the backend container's environment and is never sent to the browser.

Because nginx serves the frontend and forwards `/api`, the browser only ever talks to one origin, so no CORS setup is needed. In development, Vite's dev server does the same forwarding. nginx also tells the browser never to reuse an old copy of `index.html`, while the built JS and CSS files (which have a hash in their names) are cached for good; so after a rebuild the first reload already gets the new version, and a missing asset is a plain 404 rather than a blank page.

### Database schema

```mermaid
erDiagram
    developers ||--o{ developer_skills : has
    skills ||--o{ developer_skills : "held by"
    tasks ||--o{ task_skills : requires
    skills ||--o{ task_skills : "required by"
    developers |o--o{ tasks : "assigned to"
    tasks |o--o{ tasks : "parent of"

    developers {
        int id PK
        text name UK
    }
    skills {
        int id PK
        text name UK
    }
    developer_skills {
        int developer_id FK
        int skill_id FK
    }
    tasks {
        int id PK
        text title
        text status "To-do, In Progress or Done (CHECK)"
        int developer_id FK "NULL means unassigned"
        int parent_id FK "NULL means top-level task"
        boolean skills_by_ai
        timestamptz created_at
    }
    task_skills {
        int task_id FK
        int skill_id FK
    }
```

- Skills and developers are linked through a join table, so many developers can share a skill.
- **Subtasks** are rows in the same `tasks` table with a `parent_id`. That gives a subtask exactly the same properties as a task, and allows any depth of nesting (an "adjacency list" tree). Deleting a task deletes its subtasks (`ON DELETE CASCADE`).
- Reading a task with all of its subtasks uses a **recursive CTE** (`WITH RECURSIVE`), which walks down the `parent_id` links in one query. The backend then turns the flat rows into a nested JSON tree.
- The schema lives in `backend/src/db/schema.ts`. Every statement is idempotent (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`), so it runs safely on every start-up.

### Business rules (enforced in the backend)

1. **Assignment:** a task can only be assigned to a developer who has _every_ skill the task requires. Otherwise: `422` with a message such as `Alice cannot be assigned to this task. Missing required skill(s): Backend.`. A task with no required skills yet (the AI couldn't identify them) can't be assigned until they are picked: `422` `This task has no required skills yet, so it cannot be assigned. Please select its skills first.` The frontend only lists qualifying developers, but the backend is the source of truth.
2. **Done:** a task can only become `Done` when _all_ of its subtasks, at every depth, are `Done`. Otherwise: `422` listing the unfinished subtasks.
3. **Keeping rule 2 true:** a subtask can't be moved out of `Done` while its parent is `Done` (reopen the parent first). Without this, a Done task could end up with an unfinished subtask.
4. **Editing skills:** if a task is assigned, its required skills can only change to ones the assignee has (or the assignee changes in the same request). Otherwise: `422`. Skills set by editing are the user's choice, so the task's AI flag is cleared.

**Requests at the same moment.** Each rule is checked inside the same database transaction that makes the change, after locking the rows it depends on with `SELECT … FOR UPDATE`:

- An edit locks the task's parent (if any) and then the task itself.
- Adding subtasks locks the parent.

So two requests that touch the same task or the same parent and child run one after the other, and the second one checks the rules against what the first one saved. Without the locks, closing a parent while a subtask is being added or reopened, or assigning a developer while the skills are being changed, could each pass their check and break a rule. Locks are always taken parent first, then child, so two requests can't wait on each other forever. The LLM is called before the transaction starts, so no lock is held while waiting for it. Tests run these races in parallel to prove it.

### LLM skill identification (Part 5)

When tasks or subtasks are created without skills, the backend asks an LLM which skills they need (`backend/src/llm.ts`).

**Why Groq and `openai/gpt-oss-20b`:**

- **Speed:** Groq runs models on its own LPU hardware and is one of the fastest hosted inference APIs, so creating a task doesn't feel slow. `gpt-oss-20b` is the smaller, faster of Groq's models that support strict structured output, and classifying a title into two skills doesn't need a bigger model.
- **Reliable output:** it supports **strict structured outputs** (`response_format` with `json_schema` and `strict: true`), so the answer always matches our schema.
- **Free to try:** Groq has a free plan (no credit card), which suits a demo. Its limits are low (for this model about 10 requests a minute and 100 a day, see https://console.groq.com/docs/rate-limits), which is why the app makes only one call per create request (below).
- **Standard API:** it is OpenAI-compatible, so it's one `fetch` call with no SDK, and the model can be changed with `GROQ_MODEL`.

How it works:

- The prompt lists the skills that exist in the database and gives the three examples from the brief (few-shot prompting).
- **One call per request:** all the titles in a task tree that need skills go in a single request, numbered with `<task id="...">` tags, and the answer has one entry per id. A task with five subtasks costs one call, not six: faster, and far within the rate limits.
- **Structured output:** the JSON schema only allows `{ "tasks": [{ "id": 1, "skills": ["Frontend"] }] }` with skills from the database (`enum`), in strict mode. The backend still checks the answer (`parseResponse()`).
- `temperature: 0` for consistent answers, `reasoning_effort: "low"` (gpt-oss is a reasoning model; this is an easy task, so it keeps answers fast), and a 15-second timeout.
- The call happens **before** the database transaction opens, so a slow LLM never holds a database connection.
- **If the LLM fails** (no key, network error, rate limit) while **creating**, the tasks are still created, without skills, and the error is logged. Creating a task matters more than auto-tagging it. The user is told straight away, the tasks are marked **Needs skills**, and they can't be assigned until their skills are picked, so an outage never turns into "anyone can take it".
- **If the LLM fails during an edit** of a task that has no skills yet (for example fixing a typo), the edit is saved and the task stays **Needs skills**, so the AI being down never blocks a title fix.
- **If the LLM answers with no skills during an edit** of a task that has skills, the edit is refused with `422` and the old skills are kept, so a vague new title never wipes them.
- **If the LLM fails during an edit** that cleared existing skills, the edit is refused with `503` (`The required skills could not be identified automatically right now. Please select the skills manually or try again later.`) and the task keeps its old skills. Otherwise an outage would silently wipe a task's skills, and anyone could then be assigned to it. The trade-off is that without an API key a task's skills can be changed but not cleared completely.
- The classifier is passed into `createApp()`, so tests use a fake one and another provider could be swapped in by writing one function.

### LLM guardrails

The LLM only suggests skills from a fixed list, never assigns anyone, and every answer is checked by code. Titles that look like instructions to an AI, requests for secrets or junk are refused with `422`; hidden characters are refused without asking the LLM; requests that call the LLM are rate-limited per client; and failures never lose data. The risk-by-risk table is in [docs/guardrails.md](docs/guardrails.md).

## Logging

Structured JSON logs (pino) with a request id on every line, returned as `X-Request-Id`. They record every request, each LLM call, created, updated and deleted tasks, refusals with their reason, and suspected attacks. The API key is never logged. Details: [docs/engineering.md](docs/engineering.md#logging).

## API

Base URL: `http://localhost:3000/api` (through nginx; with `npm run dev`, the backend is also on `http://localhost:8000/api`). All bodies are JSON. Unknown fields are refused with `400`, so a typo such as `skillids` isn't silently ignored. Errors are returned as `{ "error": "message" }`.

| Method | Path                  | Description                                                 |
| ------ | --------------------- | ----------------------------------------------------------- |
| GET    | `/tasks`              | All top-level tasks, each with its `subtasks` nested inside |
| GET    | `/tasks/:id`          | One task with all its subtasks                              |
| POST   | `/tasks`              | Create a task, optionally with nested subtasks              |
| POST   | `/tasks/:id/subtasks` | Add subtasks under an existing task                         |
| PATCH  | `/tasks/:id`          | Edit title, skills, status and/or assignee                  |
| DELETE | `/tasks/:id`          | Delete a task and all its subtasks                          |
| GET    | `/developers`         | All developers with their skills                            |
| GET    | `/developers/:id`     | One developer with their skills and assigned tasks          |
| GET    | `/skills`             | All skills                                                  |
| GET    | `/skills/:id`         | One skill with the developers who have it                   |
| GET    | `/health`             | Health check (`503` if the database can't be reached)       |

### `POST /tasks`

```json
{
  "title": "As a logged-in user, I want to update my profile",
  "skillIds": [1, 2],
  "subtasks": [
    { "title": "Profile form", "subtasks": [{ "title": "Avatar upload API" }] }
  ]
}
```

- `title`: required, 1 to 500 characters.
- `skillIds`: optional. If empty or missing, the LLM identifies the skills.
- `subtasks`: optional, same shape, any depth.
- New tasks start as `To-do` and unassigned. The whole tree is saved in one transaction.
- Returns `201` with the created task tree. `400` for invalid input or unknown skill ids.

### `POST /tasks/:id/subtasks`

```json
{
  "subtasks": [
    { "title": "Crop tool", "subtasks": [{ "title": "Resize API" }] },
    { "title": "Filters" }
  ]
}
```

- `subtasks`: one or more new tasks, same shape as `POST /tasks`. They are all added in one transaction, with at most one LLM call for every title without skills.
- Returns `201` with the parent task and all its subtasks. `404` if the parent doesn't exist, `422` if it is Done (a Done task can't have unfinished subtasks; reopen it first).

### Task object (returned by the task endpoints)

```json
{
  "id": 1,
  "title": "As a logged-in user, I want to update my profile",
  "status": "To-do",
  "parentId": null,
  "developer": { "id": 3, "name": "Carol" },
  "skills": [
    { "id": 1, "name": "Frontend" },
    { "id": 2, "name": "Backend" }
  ],
  "skillsByAi": true,
  "subtasks": [/* task objects */]
}
```

### `DELETE /tasks/:id`

- Deletes the task, its subtasks at every depth, and their required skills (`ON DELETE CASCADE`). Returns `204` with no body, or `404` if the task doesn't exist.
- It can't break the Done rule: removing a task never leaves an unfinished subtask under a Done parent. Deleting the last unfinished subtask lets its parent be marked Done.

### `PATCH /tasks/:id`

```json
{ "status": "Done" }
{ "developerId": 3 }
{ "developerId": null }          // un-assign
{ "status": "In Progress", "developerId": 2 }
{ "title": "Avatar upload API", "skillIds": [2] }
{ "title": "Avatar upload API", "skillIds": [] }   // let the LLM pick skills from the title
{ "title": "Avatar upload", "subtasks": [{ "title": "Crop tool", "skillIds": [1] }] }
```

- Send only the fields that change; at least one is required.
- `title`: 1 to 500 characters. `skillIds`: replaces the required skills. An empty list asks the LLM to identify them from the (new) title, with the same guardrails as creating a task: a flagged title is refused with `422` and nothing changes, and the assignee is checked against the skills the LLM picked. If the LLM can't be used, it is refused with `503` and the old skills are kept (a task with no skills yet is saved without them instead).
- `subtasks`: new subtasks to add under this task, same shape as `POST /tasks`. They are saved in the same transaction as the other changes, so an edit is saved completely or not at all. Refused with `422` if the task is (or is being marked) Done.
- `status`: `"To-do"`, `"In Progress"` or `"Done"`.
- Returns `200` with the updated task. `400` invalid input, `404` task not found, `422` a business rule was broken (see above).

### Status codes

`200` OK · `201` created · `400` invalid request (including ids too large for the database and malformed URLs) · `404` not found · `422` valid request that breaks a business rule · `429` rate limit reached · `503` the AI couldn't pick skills for an edit, or the database is down (health check) · `500` unexpected server error.

---

## Frontend

A single-page app with two pages, plus inline editing:

- **Task list (`/`)**: summary cards that double as filters, search, a list view with nested subtasks and a board view with drag and drop. Status and assignee save straight away; the assignee menu only lists developers with every required skill, and Done is disabled until every subtask is Done.
- **Create task (`/create`)**: one card per task with **Add subtask** on each, so subtasks nest to any depth. Skills left empty are picked by the AI.
- **Editor**: fix a title or skills, add subtasks, or delete a task, all saved in one request.

Screenshots and the full feature list: [docs/frontend.md](docs/frontend.md).

## Coding practices

Strict TypeScript and runtime validation (zod) on both sides; rules enforced on the server under row locks; dependency injection so tests use a real database and a fake LLM; parameterised SQL; consistent JSON errors; structured logs; health checks and graceful shutdown; lint, format and type checks plus tests in CI; small multi-stage containers running as non-root. Each point, with where to see it in the code: [docs/engineering.md](docs/engineering.md).

## Libraries and why

| Library                                                 | Why                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Express 5**                                           | Minimal, widely known Node web framework. Version 5 passes errors from `async` routes to the error handler automatically, so no try/catch wrappers.                                                                                                                                  |
| **pg** (node-postgres)                                  | The standard PostgreSQL driver. Plain SQL with `$1` parameters (safe from SQL injection) keeps the queries visible and lets me use recursive CTEs, instead of hiding them behind an ORM.                                                                                             |
| **zod**                                                 | Validates request bodies (including the recursive subtask shape) and gives TypeScript types from the same definition.                                                                                                                                                                |
| **TypeScript**                                          | Required by the brief; catches shape mistakes between the API and the UI.                                                                                                                                                                                                            |
| **express-rate-limit**                                  | Small, widely used middleware for per-client rate limits, with standard `RateLimit` headers.                                                                                                                                                                                         |
| **pino + pino-http**                                    | Fast structured JSON logging, with request logging, request ids and built-in redaction of secrets.                                                                                                                                                                                   |
| **pino-pretty** (dev only)                              | Turns pino's JSON lines into readable, coloured lines when `LOG_PRETTY=true`, for local development. Production keeps plain JSON for log tools.                                                                                                                                      |
| **oxlint, Prettier**                                    | Linting and consistent formatting; oxlint is very fast and needs no config to be useful.                                                                                                                                                                                             |
| **tsx**                                                 | Runs TypeScript directly in development with auto-reload.                                                                                                                                                                                                                            |
| **vitest + supertest**                                  | Fast test runner (shared with the frontend) and HTTP testing against the Express app without opening a port.                                                                                                                                                                         |
| **React 19 + Vite**                                     | Required by the brief (React); Vite gives a fast dev server, a `/api` proxy and a small production build.                                                                                                                                                                            |
| **react-router**                                        | Client-side routing between the two pages of the SPA.                                                                                                                                                                                                                                |
| **@fontsource-variable/inter, space-grotesk**           | Self-hosts the two fonts (Inter for text, Space Grotesk for headings) inside the build, so the page never calls Google Fonts: no third-party request with the user's IP, no layout jump while a font loads, and it works offline. Variable fonts give every weight in one file each. |
| **@testing-library/react, user-event, jest-dom, jsdom** | Test components the way a user uses them (by label, role and text).                                                                                                                                                                                                                  |
| **nginx**                                               | Serves the static frontend build and proxies `/api` to the backend, in a small image.                                                                                                                                                                                                |
| **Groq API via `fetch`**                                | One OpenAI-compatible REST call, so no SDK dependency is needed. Chosen for speed and strict structured output (see LLM skill identification).                                                                                                                                       |

No CSS framework is used; the styling is one small CSS file.

## Assumptions

- Statuses are `To-do`, `In Progress` and `Done`.
- Developers and skills are fixed seed data (the brief only asks to read them).
- A task with no required skills means its skills aren't known yet (for example the LLM failed), not that anyone qualifies, so it can't be assigned until they are picked.
- Titles must contain at least one visible character; titles made only of spaces or invisible characters are refused.
- The skill rule and the Done rule are enforced in the backend, inside the transaction that makes the change and under row locks, not by database triggers. Both rules span several tables (developers, skills, tasks and subtasks), and keeping them in one place in TypeScript makes them easier to read, test and return clear error messages from. A trigger would be the alternative if other systems wrote to the database directly.
- Refusing junk titles is deliberate, and a reading of Part 5.3, not a gap in it. Part 5.3 says skills are generated automatically for any task saved without them. A title with no work in it, such as `test`, `TODO`, `Meeting notes` or gibberish, gives the AI nothing to infer skills from, so instead of saving a task with guessed or empty skills, the backend refuses it with `422` and says why. The same applies to insults, requests for secrets and instructions aimed at the AI. Nothing is blocked outright: picking the skills by hand skips the AI and saves any title, and a real task description is never refused.
- "All its subtasks" means every subtask at every depth, not only direct children.
- Tasks can be edited (title and skills) and deleted. Deleting a task deletes its subtasks too, after a confirmation step in the UI.
- Skills chosen by the user are never changed by the LLM; the LLM only fills in tasks with none.

## What I would add with more time

- Server-side pagination and filtering on `GET /tasks` for large task lists (filtering is in the browser today).
- Proper migrations (e.g. node-pg-migrate) instead of the idempotent start-up script.
- Retry with backoff for the LLM when it hits a rate limit.
- Authentication, and end-to-end tests (Playwright) running in CI.

## Project structure

```
backend/
  src/
    server.ts              starts the server: reads and checks settings, migrates, listens, shuts down cleanly
    app.ts                 builds the Express app (used by the server and the tests): middleware, rate limit, routes
    errors.ts              HttpError, the JSON error handler, id parsing
    logger.ts              structured logging, request ids, secret redaction
    llm.ts                 Groq skill classifier: prompt, strict schema, answer checks
    db/pool.ts, schema.ts  connection pool, schema and seed data
    routes/tasks.ts        task routes and business rules (create, read, edit, delete, subtasks)
    routes/developers.ts, skills.ts   read-only routes
  tests/                   api (integration), llm, logger, tree (unit)
  Dockerfile               multi-stage build, runs as a non-root user
frontend/
  src/
    App.tsx                top bar, routes, not-found page
    api.ts, types.ts       API client and shared types
    pages/                 TaskListPage, CreateTaskPage
    components/            TaskRow and TaskFormNode (recursive), TaskEditor, TaskBoard, FilterBar,
                           SkillPicker, SkillTags, Avatar, Icon
    taskRules.ts, filters.ts, theme.ts   pure helpers (tested on their own)
    index.css              design tokens, light and dark themes
    *.test.ts(x)           component and unit tests
  nginx.conf               static files, SPA fallback, /api proxy, caching
  Dockerfile               builds with Vite, serves with nginx
docs/                      deeper docs (testing, guardrails, frontend, engineering), diagram, screenshots
docker-compose.yml         db, backend and frontend, with health checks
.env.example               settings to copy into .env
.github/workflows/ci.yml   lint, format, type check and tests on every push
```
