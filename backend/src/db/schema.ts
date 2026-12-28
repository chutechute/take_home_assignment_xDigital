// Database schema and seed data.
// Every statement is idempotent (IF NOT EXISTS / ON CONFLICT), so it is safe
// to run on every start-up.

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS skills (
  id   SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS developers (
  id   SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

-- Many-to-many: a developer has many skills, a skill belongs to many developers.
CREATE TABLE IF NOT EXISTS developer_skills (
  developer_id INTEGER NOT NULL REFERENCES developers(id) ON DELETE CASCADE,
  skill_id     INTEGER NOT NULL REFERENCES skills(id)     ON DELETE CASCADE,
  PRIMARY KEY (developer_id, skill_id)
);

CREATE TABLE IF NOT EXISTS tasks (
  id           SERIAL PRIMARY KEY,
  title        TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'To-do'
               CHECK (status IN ('To-do', 'In Progress', 'Done')),
  -- NULL means "not assigned yet".
  developer_id INTEGER REFERENCES developers(id) ON DELETE SET NULL,
  -- Part 4: a subtask is just a task with a parent. NULL means top-level task.
  parent_id    INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
  -- Part 5: true when the required skills were identified by the LLM, not the user.
  skills_by_ai BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tasks_parent_id ON tasks(parent_id);

-- Many-to-many: a task requires many skills.
CREATE TABLE IF NOT EXISTS task_skills (
  task_id  INTEGER NOT NULL REFERENCES tasks(id)  ON DELETE CASCADE,
  skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, skill_id)
);
`;

export const SEED_SQL = `
INSERT INTO skills (name) VALUES ('Frontend'), ('Backend')
ON CONFLICT (name) DO NOTHING;

INSERT INTO developers (name) VALUES ('Alice'), ('Bob'), ('Carol'), ('Dave')
ON CONFLICT (name) DO NOTHING;

INSERT INTO developer_skills (developer_id, skill_id)
SELECT d.id, s.id
FROM (VALUES
  ('Alice', 'Frontend'),
  ('Bob',   'Backend'),
  ('Carol', 'Frontend'),
  ('Carol', 'Backend'),
  ('Dave',  'Backend')
) AS pairs(developer_name, skill_name)
JOIN developers d ON d.name = pairs.developer_name
JOIN skills     s ON s.name = pairs.skill_name
ON CONFLICT DO NOTHING;
`;
