import { Router } from "express";
import type { Logger } from "pino";
import type { PoolClient } from "pg";
import { z } from "zod";
import type { Db } from "../db/pool.js";
import { HttpError, parseId } from "../errors.js";
import type { SkillClassifier } from "../llm.js";

export const STATUSES = ["To-do", "In Progress", "Done"] as const;

// Guardrail: caps how many tasks (and so how many LLM calls) one request can create.
export const MAX_TASKS_PER_REQUEST = 50;

// ---------- Request validation ----------

/** Body of POST /tasks. A task can contain subtasks, which can contain subtasks, and so on. */
export interface NewTaskInput {
  title: string;
  skillIds?: number[];
  subtasks?: NewTaskInput[];
}

const newTaskSchema: z.ZodType<NewTaskInput> = z.lazy(() =>
  z.object({
    title: z.string().trim().min(1, "Please enter a title").max(500),
    skillIds: z.array(z.number().int().positive()).optional(),
    subtasks: z.array(newTaskSchema).optional(),
  }),
);

// Optional on POST /tasks: add the new task under an existing one.
const parentSchema = z.object({ parentId: z.number().int().positive().optional() });

// Body of PATCH /tasks/:id. Every field is optional; send only what changes.
// developerId: null un-assigns the task. skillIds replaces the required skills.
const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1, "Please enter a title").max(500).optional(),
    // An empty list means "let AI choose the skills from the title", as when creating a task.
    skillIds: z.array(z.number().int().positive()).optional(),
    status: z.enum(STATUSES).optional(),
    developerId: z.number().int().positive().nullable().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "Please provide at least one change: title, skillIds, status or developerId",
  });

// ---------- Reading tasks ----------

export interface Task {
  id: number;
  title: string;
  status: (typeof STATUSES)[number];
  parentId: number | null;
  developer: { id: number; name: string } | null;
  skills: { id: number; name: string }[];
  skillsByAi: boolean;
  subtasks: Task[];
}

// One row per task, with its developer and its skills as a JSON array.
// $1 = NULL reads every task; $1 = some id reads that task and all its descendants
// (a recursive query walks down parent_id links).
const TASKS_SQL = `
  WITH RECURSIVE subtree AS (
    SELECT id FROM tasks WHERE $1::int IS NULL OR id = $1
    UNION
    SELECT t.id FROM tasks t JOIN subtree ON t.parent_id = subtree.id
  )
  SELECT t.id, t.title, t.status, t.parent_id AS "parentId", t.skills_by_ai AS "skillsByAi",
         CASE WHEN d.id IS NULL THEN NULL
              ELSE json_build_object('id', d.id, 'name', d.name) END AS developer,
         COALESCE(json_agg(json_build_object('id', s.id, 'name', s.name) ORDER BY s.id)
                  FILTER (WHERE s.id IS NOT NULL), '[]') AS skills
  FROM tasks t
  LEFT JOIN developers d ON d.id = t.developer_id
  LEFT JOIN task_skills ts ON ts.task_id = t.id
  LEFT JOIN skills s ON s.id = ts.skill_id
  WHERE t.id IN (SELECT id FROM subtree)
  GROUP BY t.id, d.id
  ORDER BY t.id`;

/** Turns a flat list of tasks into a tree, using parentId. Returns the roots. */
export function buildTree(rows: Omit<Task, "subtasks">[], rootId?: number): Task[] {
  const byId = new Map<number, Task>();
  for (const row of rows) byId.set(row.id, { ...row, subtasks: [] });

  const roots: Task[] = [];
  for (const task of byId.values()) {
    const parent = task.parentId === null ? undefined : byId.get(task.parentId);
    const isRoot = rootId !== undefined ? task.id === rootId : task.parentId === null;
    if (isRoot) roots.push(task);
    else parent?.subtasks.push(task);
  }
  return roots;
}

async function getTaskTree(db: Db, id: number): Promise<Task | undefined> {
  const { rows } = await db.query(TASKS_SQL, [id]);
  return buildTree(rows, id)[0];
}

// ---------- Creating tasks ----------

/** A task ready to insert: skills are final, and we know whether the AI picked them. */
interface PreparedTask {
  title: string;
  skillIds: number[];
  skillsByAi: boolean;
  subtasks: PreparedTask[];
}

/** Copies the input into PreparedTasks, keeping the skills the user picked. */
function prepare(task: NewTaskInput): PreparedTask {
  return {
    title: task.title,
    skillIds: task.skillIds ?? [],
    skillsByAi: false,
    subtasks: (task.subtasks ?? []).map(prepare),
  };
}

function flatten(task: PreparedTask): PreparedTask[] {
  return [task, ...task.subtasks.flatMap(flatten)];
}

/**
 * Part 5: fills in skillIds for every task in the tree that has none, with ONE LLM call
 * for the whole tree. If the LLM fails, those tasks are still created, just without skills.
 */
async function fillMissingSkills(
  input: NewTaskInput,
  skills: { id: number; name: string }[],
  classify: SkillClassifier | undefined,
  log: Logger,
): Promise<PreparedTask> {
  const root = prepare(input);
  const needSkills = flatten(root).filter((task) => task.skillIds.length === 0);
  if (needSkills.length === 0) return root;

  // Only the start of each title is logged, to keep log lines short.
  const titles = needSkills.map((task) => task.title.slice(0, 80));
  if (!classify) {
    log.warn({ titles }, "LLM not configured: tasks saved without skills");
    return root;
  }

  const started = Date.now();
  let answers;
  try {
    answers = await classify(
      needSkills.map((task) => task.title),
      skills.map((s) => s.name),
    );
  } catch (err) {
    log.warn({ titles, err, durationMs: Date.now() - started }, "LLM failed: tasks saved without skills");
    return root;
  }
  log.info(
    { tasks: titles.map((title, i) => ({ title, ...answers[i] })), durationMs: Date.now() - started },
    "LLM identified skills",
  );

  // Guardrail: refuse titles the LLM flagged as instructions to an AI (prompt injection).
  // Nothing is saved, so the user can reword the title or pick the skills themselves.
  const flagged = needSkills.filter((_, i) => answers[i]?.suspicious).map((task) => task.title);
  if (flagged.length > 0) {
    log.warn({ titles: flagged.map((t) => t.slice(0, 80)) }, "Possible LLM attack: request refused");
    throw new HttpError(422, invalidTitleMessage(flagged));
  }

  needSkills.forEach((task, i) => {
    task.skillIds = skills.filter((s) => answers[i]?.skills.includes(s.name)).map((s) => s.id);
    task.skillsByAi = task.skillIds.length > 0;
  });
  return root;
}

/** Inserts a task, its skills and (recursively) its subtasks. Returns the new id. */
async function insertTask(client: PoolClient, task: PreparedTask, parentId: number | null) {
  const { rows } = await client.query(
    "INSERT INTO tasks (title, parent_id, skills_by_ai) VALUES ($1, $2, $3) RETURNING id",
    [task.title, parentId, task.skillsByAi],
  );
  const id: number = rows[0].id;
  for (const skillId of new Set(task.skillIds)) {
    await client.query("INSERT INTO task_skills (task_id, skill_id) VALUES ($1, $2)", [id, skillId]);
  }
  for (const sub of task.subtasks) {
    await insertTask(client, sub, id);
  }
  return id;
}

// Invisible characters can hide text from people while an LLM still reads it.
// \p{Cf} = "format" characters (zero-width spaces, text-direction marks, ...) and
// \p{Cc} = control characters, except tab and line breaks.
const HIDDEN_CHARACTERS = /(?![\t\n\r])[\p{Cc}\p{Cf}]/u;

/** The message for titles we refuse, naming each one. */
function invalidTitleMessage(titles: string[]): string {
  return titles.length === 1
    ? `Unable to process the title ${quote(titles)}. It does not appear to be a valid task description. Please revise the title or select the required skills manually.`
    : `Unable to process the titles ${quote(titles)}. They do not appear to be valid task descriptions. Please revise the titles or select the required skills manually.`;
}

/** Guardrail without the LLM: refuses titles with hidden or control characters. */
function checkHiddenCharacters(titles: string[], log: Logger) {
  const bad = titles.filter((t) => HIDDEN_CHARACTERS.test(t));
  if (bad.length > 0) {
    log.warn({ titles: bad.map((t) => t.slice(0, 80)) }, "Hidden characters in title: request refused");
    throw new HttpError(422, invalidTitleMessage(bad));
  }
}

/** Formats titles for a message: "A", "B" (long titles are shortened). */
function quote(titles: string[]): string {
  return titles.map((t) => `"${t.length > 120 ? `${t.slice(0, 117)}...` : t}"`).join(", ");
}

function allTitles(task: NewTaskInput): string[] {
  return [task.title, ...(task.subtasks ?? []).flatMap(allTitles)];
}

function countTasks(task: NewTaskInput): number {
  return 1 + (task.subtasks ?? []).reduce((sum, sub) => sum + countTasks(sub), 0);
}

function collectSkillIds(task: NewTaskInput): number[] {
  return [...(task.skillIds ?? []), ...(task.subtasks ?? []).flatMap(collectSkillIds)];
}

// ---------- Routes ----------

export function tasksRouter(db: Db, classify: SkillClassifier | undefined): Router {
  const router = Router();

  // All tasks, as a tree: top-level tasks with their subtasks nested inside.
  router.get("/", async (_req, res) => {
    const { rows } = await db.query(TASKS_SQL, [null]);
    res.json(buildTree(rows));
  });

  // One task with all its subtasks.
  router.get("/:id", async (req, res) => {
    const task = await getTaskTree(db, parseId(req.params.id));
    if (!task) throw new HttpError(404, "Task not found.");
    res.json(task);
  });

  // Create a task, optionally with nested subtasks. New tasks start as "To-do", unassigned.
  // With parentId, the new task is added as a subtask of an existing task.
  router.post("/", async (req, res) => {
    const input = newTaskSchema.parse(req.body);
    const { parentId } = parentSchema.parse(req.body);
    if (countTasks(input) > MAX_TASKS_PER_REQUEST) {
      throw new HttpError(
        400,
        `A maximum of ${MAX_TASKS_PER_REQUEST} tasks can be created at once. Please split the request.`,
      );
    }
    checkHiddenCharacters(allTitles(input), req.log);

    const { rows: skills } = await db.query("SELECT id, name FROM skills ORDER BY id");
    const unknown = collectSkillIds(input).filter((id) => !skills.some((s) => s.id === id));
    if (unknown.length > 0) throw new HttpError(400, `Unknown skill ID(s): ${unknown.join(", ")}.`);

    if (parentId !== undefined) {
      const { rows: parent } = await db.query("SELECT status FROM tasks WHERE id = $1", [parentId]);
      if (parent.length === 0) throw new HttpError(404, "Parent task not found.");
      // Keeps rule 4.2 true: a Done task never has an unfinished subtask.
      if (parent[0].status === "Done") {
        throw new HttpError(
          422,
          "Subtasks cannot be added to a task that is Done. Please reopen the task first.",
        );
      }
    }

    // Call the LLM before opening the transaction, so a slow LLM doesn't hold a DB connection.
    const withSkills = await fillMissingSkills(input, skills, classify, req.log);

    // A transaction makes the whole tree save, or none of it.
    const client = await db.connect();
    let id: number;
    try {
      await client.query("BEGIN");
      id = await insertTask(client, withSkills, parentId ?? null);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    req.log.info({ taskId: id, taskCount: countTasks(input) }, "Task created");
    res.status(201).json(await getTaskTree(db, id));
  });

  // Change a task's status and/or assignee, enforcing the business rules.
  // Edit a task: title, required skills, status and/or assignee, enforcing the business rules.
  router.patch("/:id", async (req, res) => {
    const id = parseId(req.params.id);
    const { title, status, developerId, ...body } = updateTaskSchema.parse(req.body);
    let skillIds = body.skillIds;
    if (title !== undefined) checkHiddenCharacters([title], req.log);

    const { rows } = await db.query(
      `SELECT t.id, t.title, t.status, t.developer_id, p.status AS parent_status
       FROM tasks t LEFT JOIN tasks p ON p.id = t.parent_id
       WHERE t.id = $1`,
      [id],
    );
    if (rows.length === 0) throw new HttpError(404, "Task not found.");
    const current = rows[0];

    if (skillIds) {
      const { rows: known } = await db.query("SELECT id FROM skills WHERE id = ANY($1)", [skillIds]);
      const unknown = skillIds.filter((sid) => !known.some((k) => k.id === sid));
      if (unknown.length > 0) throw new HttpError(400, `Unknown skill ID(s): ${unknown.join(", ")}.`);
    }

    // No skills picked: the LLM identifies them from the (new) title, with the same guardrails
    // as creating a task. A flagged title is refused with 422 and nothing is changed.
    let skillsByAi = false;
    if (skillIds && skillIds.length === 0) {
      const { rows: allSkills } = await db.query("SELECT id, name FROM skills ORDER BY id");
      const picked = await fillMissingSkills({ title: title ?? current.title }, allSkills, classify, req.log);
      skillIds = picked.skillIds;
      skillsByAi = picked.skillsByAi;
    }

    // The assignee after this change must have every skill required after this change.
    const assignee: number | null = developerId !== undefined ? developerId : current.developer_id;
    const requiredSkills = skillIds ?? (await getTaskSkillIds(db, id));
    if (assignee !== null && (developerId != null || skillIds)) {
      await checkDeveloperHasSkills(db, assignee, requiredSkills);
    }

    if (status === "Done" && current.status !== "Done") {
      // Part 4.2: every subtask (at any depth) must be Done first.
      const { rows: open } = await db.query(
        `WITH RECURSIVE descendants AS (
           SELECT id, title, status FROM tasks WHERE parent_id = $1
           UNION ALL
           SELECT t.id, t.title, t.status FROM tasks t JOIN descendants d ON t.parent_id = d.id
         )
         SELECT title FROM descendants WHERE status <> 'Done'`,
        [id],
      );
      if (open.length > 0) {
        throw new HttpError(
          422,
          `This task cannot be marked as Done until all of its subtasks are Done. Incomplete subtasks: ${quote(open.map((r) => r.title))}.`,
        );
      }
    }

    if (status !== undefined && status !== "Done" && current.parent_status === "Done") {
      // Keeps rule 4.2 true afterwards: a Done task never has an unfinished subtask.
      throw new HttpError(
        422,
        "This subtask cannot be reopened while its parent task is Done. Please reopen the parent task first.",
      );
    }

    // A transaction, because changing skills touches two tables.
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE tasks SET
           title = COALESCE($2, title),
           status = COALESCE($3, status),
           developer_id = CASE WHEN $4 THEN $5::int ELSE developer_id END
         WHERE id = $1`,
        [id, title ?? null, status ?? null, developerId !== undefined, developerId ?? null],
      );
      if (skillIds) {
        // The new skills (picked by a person, or by the LLM when none were picked) replace the old ones.
        await client.query("DELETE FROM task_skills WHERE task_id = $1", [id]);
        for (const skillId of new Set(skillIds)) {
          await client.query("INSERT INTO task_skills (task_id, skill_id) VALUES ($1, $2)", [id, skillId]);
        }
        await client.query("UPDATE tasks SET skills_by_ai = $2 WHERE id = $1", [id, skillsByAi]);
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    req.log.info(
      { taskId: id, titleChanged: title !== undefined, skillIds, status, developerId },
      "Task updated",
    );
    res.json(await getTaskTree(db, id));
  });

  return router;
}

async function getTaskSkillIds(db: Db, taskId: number): Promise<number[]> {
  const { rows } = await db.query("SELECT skill_id FROM task_skills WHERE task_id = $1", [taskId]);
  return rows.map((r) => r.skill_id);
}

/** Throws unless the developer exists and has every one of the given skills. */
async function checkDeveloperHasSkills(db: Db, developerId: number, skillIds: number[]) {
  const dev = await db.query("SELECT name FROM developers WHERE id = $1", [developerId]);
  if (dev.rows.length === 0) throw new HttpError(400, `Developer ${developerId} was not found.`);

  const { rows: missing } = await db.query(
    `SELECT name FROM skills
     WHERE id = ANY($1)
       AND id NOT IN (SELECT skill_id FROM developer_skills WHERE developer_id = $2)
     ORDER BY id`,
    [skillIds, developerId],
  );
  if (missing.length > 0) {
    throw new HttpError(
      422,
      `${dev.rows[0].name} cannot be assigned to this task. Missing required skill(s): ${missing.map((r) => r.name).join(", ")}.`,
    );
  }
}
