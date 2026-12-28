# Task Assignment App

A full-stack app for creating tasks (with nested subtasks), assigning them to developers who have the right skills, and tracking their status. Skills that the user doesn't pick are identified automatically by an LLM (Google Gemini).

- **Frontend:** React 19 + TypeScript, built with Vite, served by nginx
- **Backend:** Node.js + Express 5 + TypeScript
- **Database:** PostgreSQL 17
- **LLM:** Google Gemini API (structured JSON output)
- **Runs with:** Docker Compose

---

## Quick start (Docker)

You need Docker Desktop (or Docker Engine with the Compose plugin).

```bash
git clone <this-repo-url>
cd <repo-folder>
cp .env.example .env          # then put your Gemini API key in .env
docker compose up --build
```

Then open **http://localhost:3000**.

| Service  | URL                              | What it is                                   |
| -------- | -------------------------------- | -------------------------------------------- |
| frontend | http://localhost:3000            | The React app (nginx also proxies `/api`)    |
| backend  | http://localhost:8000/api/health | The REST API                                 |
| db       | (internal only)                  | PostgreSQL; data kept in the `db-data` volume |

The backend creates the tables and seeds the developers and skills on start-up, so there is nothing else to set up. To start again with an empty database: `docker compose down -v`.

### Configuration

| Variable         | Where                     | Default                                              | Purpose                                                                 |
| ---------------- | ------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------- |
| `GEMINI_API_KEY` | `.env`                    | (empty)                                              | Gemini API key. Free at https://aistudio.google.com/apikey             |
| `GEMINI_MODEL`   | `.env`                    | `gemini-2.5-flash`                                   | Which Gemini model to use                                               |
| `DATABASE_URL`   | backend env               | `postgres://postgres:postgres@localhost:5432/taskapp` | PostgreSQL connection string                                            |
| `PORT`           | backend env               | `8000`                                               | API port                                                                |

Without `GEMINI_API_KEY` the app still works; tasks created without skills simply stay without skills (a warning is logged at start-up).

## Running without Docker (for development)

Needs Node.js 22+ and a local PostgreSQL.

```bash
# 1. Database
createdb taskapp

# 2. Backend (http://localhost:8000)
cd backend
npm install
GEMINI_API_KEY=your-key npm run dev

# 3. Frontend (http://localhost:3000, proxies /api to the backend)
cd frontend
npm install
npm run dev
```

## Tests

```bash
# Backend: needs a PostgreSQL test database (the tests drop and recreate the tables in it)
createdb taskapp_test
cd backend && npm test        # or set TEST_DATABASE_URL to point elsewhere

# Frontend: no backend needed (fetch is faked)
cd frontend && npm test
```

- **Backend (20 tests):** integration tests call the real Express app with `supertest` against a real PostgreSQL database, with a fake LLM so they are fast and predictable. They cover reading skills and developers, creating nested tasks, LLM skill identification (including when the LLM fails), the assignment skill check, and the subtask "Done" rule. Unit tests check the Gemini request and response parsing with `fetch` mocked.
- **Frontend (6 tests):** React Testing Library tests for listing tasks and subtasks, filtering assignees by skill, disabling "Done", showing API errors, and creating a task with nested subtasks.

---

## System design

```
 Browser (React SPA)
        │  fetch("/api/...")
        ▼
 nginx (frontend container, :3000)
   ├── /        → static React build (index.html for every page, React Router picks the page)
   └── /api/*   → backend:8000
                    │
                    ▼
        Express API (backend container, :8000)
          ├── validates input (zod)
          ├── enforces the business rules
          ├── calls Gemini for missing skills ───────► Gemini API
          └── SQL via node-postgres
                    │
                    ▼
            PostgreSQL (db container)
```

Because nginx serves the frontend and forwards `/api`, the browser only ever talks to one origin, so no CORS setup is needed. In development, Vite's dev server does the same forwarding.

### Database schema

```
skills            developers          developer_skills (many-to-many)
───────           ──────────          ────────────────
id   PK           id   PK             developer_id  FK → developers
name UNIQUE       name UNIQUE         skill_id      FK → skills

tasks                                  task_skills (many-to-many)
─────                                  ───────────
id            PK                       task_id   FK → tasks
title         TEXT                     skill_id  FK → skills
status        'To-do' | 'In Progress' | 'Done'  (CHECK constraint)
developer_id  FK → developers, NULL = unassigned
parent_id     FK → tasks,      NULL = top-level task   (Part 4: subtasks)
created_at
```

- Skills and developers are linked through a join table, so many developers can share a skill.
- **Subtasks** are rows in the same `tasks` table with a `parent_id`. That gives a subtask exactly the same properties as a task, and allows any depth of nesting (an "adjacency list" tree). Deleting a task deletes its subtasks (`ON DELETE CASCADE`).
- Reading a task with all of its subtasks uses a **recursive CTE** (`WITH RECURSIVE`), which walks down the `parent_id` links in one query. The backend then turns the flat rows into a nested JSON tree.
- The schema lives in `backend/src/db/schema.ts`. Every statement is idempotent (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`), so it runs safely on every start-up.

### Business rules (enforced in the backend)

1. **Assignment:** a task can only be assigned to a developer who has *every* skill the task requires. Otherwise: `422` with a message such as `Alice does not have the required skill(s): Backend`. A task with no required skills can go to anyone. The frontend only lists qualifying developers, but the backend is the source of truth.
2. **Done:** a task can only become `Done` when *all* of its subtasks, at every depth, are `Done`. Otherwise: `422` listing the unfinished subtasks.
3. **Keeping rule 2 true:** a subtask can't be moved out of `Done` while its parent is `Done` (reopen the parent first). Without this, a Done task could end up with an unfinished subtask.

### LLM skill identification (Part 5)

When a task or subtask is created without skills, the backend asks Gemini which skills it needs (`backend/src/llm.ts`):

- The prompt lists the skills that exist in the database and gives the three examples from the brief (few-shot prompting).
- **Structured output:** the request sets `responseMimeType: "application/json"` and a `responseSchema` that only allows an array of those skill names, so the answer can be parsed reliably instead of reading free text. The backend still filters the answer against the known skills.
- `temperature: 0` for consistent answers, and a 15-second timeout.
- All the LLM calls for one task tree run **in parallel**, and **before** the database transaction opens, so a slow LLM never holds a database connection.
- **If the LLM fails** (no key, network error, quota), the task is still created, without skills, and the error is logged. Creating a task matters more than auto-tagging it.
- The classifier is passed into `createApp()`, so tests use a fake one and another provider could be swapped in by writing one function.

---

## API

Base URL: `http://localhost:3000/api` (through nginx) or `http://localhost:8000/api` (backend directly). All bodies are JSON. Errors are returned as `{ "error": "message" }`.

| Method | Path              | Description                                                  |
| ------ | ----------------- | ------------------------------------------------------------ |
| GET    | `/tasks`          | All top-level tasks, each with its `subtasks` nested inside  |
| GET    | `/tasks/:id`      | One task with all its subtasks                               |
| POST   | `/tasks`          | Create a task, optionally with nested subtasks               |
| PATCH  | `/tasks/:id`      | Change status and/or assignee                                |
| GET    | `/developers`     | All developers with their skills                             |
| GET    | `/developers/:id` | One developer with their skills and assigned tasks           |
| GET    | `/skills`         | All skills                                                   |
| GET    | `/skills/:id`     | One skill with the developers who have it                    |
| GET    | `/health`         | Health check                                                 |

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

### Task object (returned by the task endpoints)

```json
{
  "id": 1,
  "title": "As a logged-in user, I want to update my profile",
  "status": "To-do",
  "parentId": null,
  "developer": { "id": 3, "name": "Carol" },
  "skills": [{ "id": 1, "name": "Frontend" }, { "id": 2, "name": "Backend" }],
  "subtasks": [ /* task objects */ ]
}
```

### `PATCH /tasks/:id`

```json
{ "status": "Done" }
{ "developerId": 3 }
{ "developerId": null }          // un-assign
{ "status": "In Progress", "developerId": 2 }
```

- `status`: `"To-do"`, `"In Progress"` or `"Done"`.
- Returns `200` with the updated task. `400` invalid input, `404` task not found, `422` a business rule was broken (see above).

### Status codes

`200` OK · `201` created · `400` invalid request · `404` not found · `422` valid request that breaks a business rule · `500` unexpected server error.

---

## Frontend

Two pages in a single-page app (React Router):

- **Tasks (`/`)**: a table of all tasks, with subtasks indented under their parent. Status and assignee are dropdowns that save immediately. The assignee list only shows developers who have all the required skills, and "Done" is disabled until every subtask is Done. If the backend rejects a change, its error message is shown.
- **Create Task (`/create`)**: a form for the task title and skills. **Add Subtask** adds a nested form, and every subtask has its own Add Subtask button, so subtasks can be nested to any depth. If no skill is ticked, the form says the AI will identify them.

Key components:

- `TaskRow` renders one task row and then renders itself for each subtask (recursion), with deeper indentation.
- `TaskFormNode` renders the form for one task and then renders itself for each subtask. The whole draft tree lives in `CreateTaskPage`'s state. A child sends its updated version up through `onChange`, and the parent replaces that child in its `subtasks` list (immutable updates, so React re-renders correctly).
- `api.ts` wraps `fetch` and turns API errors into thrown `Error`s with the server's message.

## Libraries and why

| Library                                     | Why                                                                                                         |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Express 5**                               | Minimal, widely known Node web framework. Version 5 passes errors from `async` routes to the error handler automatically, so no try/catch wrappers. |
| **pg** (node-postgres)                      | The standard PostgreSQL driver. Plain SQL with `$1` parameters (safe from SQL injection) keeps the queries visible and lets me use recursive CTEs, instead of hiding them behind an ORM. |
| **zod**                                     | Validates request bodies (including the recursive subtask shape) and gives TypeScript types from the same definition. |
| **TypeScript**                              | Required by the brief; catches shape mistakes between the API and the UI.                                   |
| **tsx**                                     | Runs TypeScript directly in development with auto-reload.                                                   |
| **vitest + supertest**                      | Fast test runner (shared with the frontend) and HTTP testing against the Express app without opening a port. |
| **React 19 + Vite**                         | Required by the brief (React); Vite gives a fast dev server, a `/api` proxy and a small production build.   |
| **react-router**                            | Client-side routing between the two pages of the SPA.                                                       |
| **@testing-library/react, user-event, jsdom** | Test components the way a user uses them (by label, role and text).                                       |
| **nginx**                                   | Serves the static frontend build and proxies `/api` to the backend, in a small image.                       |
| **Gemini API via `fetch`**                  | One REST call, so no SDK dependency is needed. Gemini has a free tier and supports structured JSON output.  |

No CSS framework is used; the styling is one small CSS file.

## Assumptions

- Statuses are `To-do`, `In Progress` and `Done`.
- Developers and skills are fixed seed data (the brief only asks to read them).
- A task with no required skills (for example, if the LLM failed) can be assigned to any developer.
- "All its subtasks" means every subtask at every depth, not only direct children.
- Tasks can't be deleted or renamed (not in the brief).
- Skills chosen by the user are never changed by the LLM; the LLM only fills in tasks with none.

## What I would add with more time

- **Concurrency:** lock the parent and child rows (`SELECT … FOR UPDATE`) during status changes, so two simultaneous updates can't break the "Done" rule.
- Pagination and filtering on `GET /tasks`, and editing or deleting tasks.
- Proper migrations (e.g. node-pg-migrate) instead of the idempotent start-up script.
- Retry with backoff for the LLM, and showing users which skills were AI-generated.
- Authentication, and end-to-end tests (Playwright) running in CI.

## Project structure

```
backend/
  src/
    server.ts            starts the server (reads env, migrates, listens)
    app.ts               builds the Express app (used by server and tests)
    errors.ts            HttpError and the JSON error handler
    llm.ts               Gemini skill classifier
    db/pool.ts, schema.ts  connection pool, schema and seed data
    routes/tasks.ts, developers.ts, skills.ts
  tests/                 api.test.ts (integration), llm.test.ts (unit)
frontend/
  src/
    App.tsx              navigation and routes
    api.ts, types.ts     API client and shared types
    pages/               TaskListPage, CreateTaskPage
    components/          TaskRow, TaskFormNode (both recursive)
    App.test.tsx
  nginx.conf             static files + /api proxy
docker-compose.yml
```
