# Tests

[← Back to the README](../README.md)

How to run them is in the [README](../README.md#tests).

**136 tests in total.** Every one runs in CI on each push, together with lint, format check and type check.

| Suite                             | Tests | What it proves                                                                                 |
| --------------------------------- | ----: | ---------------------------------------------------------------------------------------------- |
| `backend/tests/api.test.ts`       |    69 | Every route through real HTTP calls against a real PostgreSQL, with a fake LLM. Grouped below. |
| `backend/tests/llm.test.ts`       |     6 | The Groq request (prompt, strict schema, timeout) and parsing its answer, with `fetch` mocked. |
| `backend/tests/logger.test.ts`    |     2 | The API key never reaches the logs; request ids are returned.                                  |
| `backend/tests/tree.test.ts`      |     3 | Flat rows become the right nested task tree.                                                   |
| `frontend/src/App.test.tsx`       |    44 | What a user sees and does, with React Testing Library and a faked API. Grouped below.          |
| `frontend/src/taskRules, filters` |    12 | Pure helpers: qualified developers, subtask progress, counts, search and filters.              |

What the integration and component tests cover:

| Area               | Covered                                                                                                                                                                                                                                                     |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reading            | Tasks with nested subtasks in order, developers and skills, 404s and invalid ids                                                                                                                                                                            |
| Creating           | Nested trees in one transaction, adding several subtasks to an existing task, refusing a Done or missing parent                                                                                                                                             |
| Business rules     | Assignment by skill (also when skills change), the Done rule at any depth, no reopening under a Done parent, deleting tasks with their subtasks                                                                                                             |
| Requests at once   | Closing a parent while its subtask is reopened, assigning while skills change, a parent closed while the LLM works: the rules still hold                                                                                                                    |
| LLM                | One call per request, skills picked for titles without them, flagged titles refused, failures handled (save without skills on create, 503 and skills kept on edit)                                                                                          |
| Input and security | Length and count limits, hidden characters (but Persian text and emoji allowed), unknown fields, SQL injection and HTML titles stored harmlessly, 4xx instead of 500 for bad input, rate limit                                                              |
| Operations         | Health check fails when the database is down; logs never contain the API key                                                                                                                                                                                |
| User interface     | Listing, filtering and the summary cards, assigning and status changes, the board with drag and drop and snap-back, creating nested tasks, editing, deleting with a confirmation, error messages shown where the user is looking, dark mode, not-found page |
