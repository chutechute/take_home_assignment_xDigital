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

// Largest id PostgreSQL's INTEGER can hold. Bigger ids are refused with 400, not a 500.
export const MAX_ID = 2_147_483_647;
const idSchema = z.number().int().positive().max(MAX_ID);

/** Body of POST /tasks. A task can contain subtasks, which can contain subtasks, and so on. */
export interface NewTaskInput {
  title: string;
  skillIds?: number[];
  subtasks?: NewTaskInput[];
}

// Characters that show nothing on screen: whitespace, format and control characters, and
// "blank" letters such as the Hangul filler and the empty Braille pattern.
const INVISIBLE = /[\s\p{Cf}\p{Cc}\u115F\u1160\u2800\u3164\uFFA0]/gu;

/** A title: trimmed, 1 to 500 characters, with at least one character that can be seen. */
const titleSchema = z
  .string()
  .trim()
  .min(1, "Please enter a title")
  .max(500)
  .refine((title) => title.replace(INVISIBLE, "") !== "", "Please enter a title with visible text");

// .strict() refuses unknown fields, so a typo such as "skillids" is an error instead of
// being ignored (which would quietly hand the skills to the AI).
const newTaskSchema: z.ZodType<NewTaskInput> = z.lazy(() =>
  z
    .object({
      title: titleSchema,
      skillIds: z.array(idSchema).optional(),
      subtasks: z.array(newTaskSchema).optional(),
    })
    .strict(),
);

// Body of POST /tasks/:id/subtasks: one or more new subtasks (each with its own subtasks).
const newSubtasksSchema = z
  .object({ subtasks: z.array(newTaskSchema).min(1, "Please add at least one subtask") })
  .strict();

// Body of PATCH /tasks/:id. Every field is optional; send only what changes.
// developerId: null un-assigns the task. skillIds replaces the required skills.
const updateTaskSchema = z
  .object({
    title: titleSchema.optional(),
    // An empty list means "let AI choose the skills from the title", as when creating a task.
    skillIds: z.array(idSchema).optional(),
    status: z.enum(STATUSES).optional(),
    developerId: idSchema.nullable().optional(),
    // New subtasks to add under this task, saved in the same transaction as the other changes,
    // so an edit is saved completely or not at all.
    subtasks: z.array(newTaskSchema).optional(),
  })
  .strict()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "Please provide at least one change: title, skillIds, status, developerId or subtasks",
  });

/**
 * True when a request body (a task, a list of tasks, or an edit) will need the LLM: some task
 * in it has no skills. Used by the rate limit, before validation, so it walks the raw body
 * without recursion and gives up (answering true) on a body too big to be accepted anyway.
 */
export function needsLlm(body: unknown, { isEdit = false } = {}): boolean {
  const b = body as { skillIds?: unknown; subtasks?: unknown } | null;
  if (isEdit) {
    if (Array.isArray(b?.skillIds) && b.skillIds.length === 0) return true;
    return Array.isArray(b?.subtasks) && needsLlm(b.subtasks);
  }
  const stack: unknown[] = Array.isArray(body) ? [...body] : [body];
  for (let seen = 0; stack.length > 0; seen++) {
    if (seen > MAX_TASKS_PER_REQUEST) return true;
    const task = stack.pop() as { skillIds?: unknown; subtasks?: unknown } | null;
    if (!Array.isArray(task?.skillIds) || task.skillIds.length === 0) return true;
    if (Array.isArray(task.subtasks)) stack.push(...task.subtasks);
  }
  return false;
}

/**
 * Counts the tasks in a raw request body without recursion, stopping as soon as there are
 * too many. Runs before zod, so a deeply nested body is refused with 400 instead of
 * overflowing the stack.
 */
function checkTaskCount(roots: unknown) {
  const stack: unknown[] = Array.isArray(roots) ? [...roots] : [roots];
  let count = 0;
  while (stack.length > 0) {
    const task = stack.pop();
    count += 1;
    if (count > MAX_TASKS_PER_REQUEST) {
      throw new HttpError(
        400,
        `A maximum of ${MAX_TASKS_PER_REQUEST} tasks can be created at once. Please split the request.`,
      );
    }
    const subtasks = (task as { subtasks?: unknown } | null)?.subtasks;
    if (Array.isArray(subtasks)) stack.push(...subtasks);
  }
}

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

/** What to do when the LLM can't be used (no key, an error or a timeout). */
type WhenLlmUnavailable = "save-without-skills" | "refuse";

/**
 * Part 5: fills in skillIds for every task in the trees that has none, with ONE LLM call
 * for all of them. When the LLM can't be used, new tasks are saved without skills, but an
 * edit is refused with 503, so a task never loses the skills it had.
 */
async function fillMissingSkills(
  inputs: NewTaskInput[],
  skills: { id: number; name: string }[],
  classify: SkillClassifier | undefined,
  log: Logger,
  whenUnavailable: WhenLlmUnavailable,
): Promise<PreparedTask[]> {
  const roots = inputs.map(prepare);
  const needSkills = roots.flatMap(flatten).filter((task) => task.skillIds.length === 0);
  if (needSkills.length === 0) return roots;

  // Only the start of each title is logged, to keep log lines short.
  const titles = needSkills.map((task) => task.title.slice(0, 80));
  const unavailable = (reason: string, details: object) => {
    if (whenUnavailable === "refuse") {
      log.warn({ titles, ...details }, `${reason}: edit refused`);
      throw new HttpError(
        503,
        "The required skills could not be identified automatically right now. Please select the skills manually or try again later.",
      );
    }
    log.warn({ titles, ...details }, `${reason}: tasks saved without skills`);
    return roots;
  };
  if (!classify) return unavailable("LLM not configured", {});

  const started = Date.now();
  let answers;
  try {
    answers = await classify(
      needSkills.map((task) => task.title),
      skills.map((s) => s.name),
    );
  } catch (err) {
    return unavailable("LLM failed", { err, durationMs: Date.now() - started });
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
  return roots;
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
// \p{Cc} = control characters, except tab and line breaks. The zero-width joiner and
// non-joiner (U+200D, U+200C) are allowed: emoji such as family emoji and languages such as
// Persian need them, and they carry no hidden text on their own.
const HIDDEN_CHARACTERS = /(?![\t\n\r\u200C\u200D])[\p{Cc}\p{Cf}]/u;

/** The message for titles the AI flagged, naming each one. */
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
    throw new HttpError(
      422,
      `The title ${quote(bad)} contains hidden or control characters. Please retype the title without them.`,
    );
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

/** Runs fn in a transaction: everything it writes is saved, or none of it. */
async function inTransaction<T>(db: Db, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Part 4.2 depends on two tasks at once: a parent and its subtasks. Every change that could
// break the rule (marking a task Done, reopening a subtask, adding a subtask) first locks the
// PARENT's row with SELECT ... FOR UPDATE inside its transaction, and checks the rule after
// taking the lock. Two such changes on the same family then run one after the other, so
// neither can slip past the other's check. Locks are always taken parent first, then child,
// so two requests can't wait on each other forever.

const SUBTASK_OF_DONE_MESSAGE =
  "Subtasks cannot be added to a task that is Done. Please reopen the task first.";

// ---------- Routes ----------

export function tasksRouter(db: Db, classify: SkillClassifier | undefined): Router {
  const router = Router();

  /**
   * Validates new tasks, picks missing skills with the LLM, then inserts them in one
   * transaction, under parentId if given. Returns the new tasks' ids.
   */
  /**
   * Checks new tasks (titles and skill ids) and asks the LLM for missing skills. Runs before
   * any transaction, so a slow LLM doesn't hold a DB connection or a lock.
   */
  async function prepareNewTasks(inputs: NewTaskInput[], log: Logger): Promise<PreparedTask[]> {
    checkHiddenCharacters(inputs.flatMap(allTitles), log);
    const { rows: skills } = await db.query("SELECT id, name FROM skills ORDER BY id");
    const unknown = inputs.flatMap(collectSkillIds).filter((id) => !skills.some((s) => s.id === id));
    if (unknown.length > 0) throw new HttpError(400, `Unknown skill ID(s): ${unknown.join(", ")}.`);
    return fillMissingSkills(inputs, skills, classify, log, "save-without-skills");
  }

  async function createTasks(inputs: NewTaskInput[], parentId: number | null, log: Logger) {
    // Checked here too, so the user gets the answer before waiting for the LLM.
    if (parentId !== null) await checkCanAddSubtasks(db, parentId);
    const prepared = await prepareNewTasks(inputs, log);

    const ids = await inTransaction(db, async (client) => {
      // Checked again under the parent's lock: the parent may have been closed meanwhile.
      if (parentId !== null) await checkCanAddSubtasks(client, parentId, { lock: true });
      const created: number[] = [];
      for (const task of prepared) created.push(await insertTask(client, task, parentId));
      return created;
    });
    log.info(
      { taskIds: ids, parentId, taskCount: inputs.reduce((n, t) => n + countTasks(t), 0) },
      "Task created",
    );
    return ids;
  }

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
  router.post("/", async (req, res) => {
    checkTaskCount(req.body);
    const input = newTaskSchema.parse(req.body);
    const [id] = await createTasks([input], null, req.log);
    res.status(201).json(await getTaskTree(db, id));
  });

  // Add one or more subtasks (each with its own subtasks) to an existing task, in one
  // request: one transaction and at most one LLM call. Returns the parent with all subtasks.
  router.post("/:id/subtasks", async (req, res) => {
    const parentId = parseId(req.params.id);
    checkTaskCount(req.body?.subtasks ?? []);
    const { subtasks } = newSubtasksSchema.parse(req.body);
    await createTasks(subtasks, parentId, req.log);
    res.status(201).json(await getTaskTree(db, parentId));
  });

  // Edit a task: title, required skills, status and/or assignee, enforcing the business rules.
  router.patch("/:id", async (req, res) => {
    const id = parseId(req.params.id);
    checkTaskCount(req.body?.subtasks ?? []);
    const { title, status, developerId, subtasks, ...body } = updateTaskSchema.parse(req.body);
    let skillIds = body.skillIds;
    if (title !== undefined) checkHiddenCharacters([title], req.log);

    // A first read, outside the transaction: enough to fail fast and to give the LLM a title.
    const { rows } = await db.query(
      `SELECT title, status, (SELECT count(*)::int FROM task_skills WHERE task_id = $1) AS "skillCount"
       FROM tasks WHERE id = $1`,
      [id],
    );
    if (rows.length === 0) throw new HttpError(404, "Task not found.");
    if (subtasks && (status ?? rows[0].status) === "Done") throw new HttpError(422, SUBTASK_OF_DONE_MESSAGE);

    if (skillIds) {
      const { rows: known } = await db.query("SELECT id FROM skills WHERE id = ANY($1)", [skillIds]);
      const unknown = skillIds.filter((sid) => !known.some((k) => k.id === sid));
      if (unknown.length > 0) throw new HttpError(400, `Unknown skill ID(s): ${unknown.join(", ")}.`);
    }

    // No skills picked: the LLM identifies them from the (new) title, with the same guardrails
    // as creating a task. A flagged title is refused with 422. If the LLM can't be used, an edit
    // that would replace existing skills is refused with 503, so no skills are lost; a task that
    // has no skills yet is saved without them, so a typo fix never depends on the AI. Done
    // before the transaction, so no lock is held while waiting for the LLM.
    let skillsByAi = false;
    if (skillIds && skillIds.length === 0) {
      const { rows: allSkills } = await db.query("SELECT id, name FROM skills ORDER BY id");
      const [picked] = await fillMissingSkills(
        [{ title: title ?? rows[0].title }],
        allSkills,
        classify,
        req.log,
        rows[0].skillCount > 0 ? "refuse" : "save-without-skills",
      );
      // The AI answered but found no skills: replacing a task's skills with none would lose
      // them, so the edit is refused and the user picks them instead.
      if (rows[0].skillCount > 0 && picked.skillIds.length === 0) {
        throw new HttpError(
          422,
          "The required skills could not be identified from this title. Please select the skills manually.",
        );
      }
      skillIds = picked.skillIds;
      skillsByAi = picked.skillsByAi;
    }
    const newSubtasks = subtasks ? await prepareNewTasks(subtasks, req.log) : [];

    await inTransaction(db, async (client) => {
      // Lock the parent (if any), then the task itself, and read the current state under the
      // locks. Every rule below is checked against this state, which no other request can
      // change until this transaction ends.
      const { rows: link } = await client.query("SELECT parent_id FROM tasks WHERE id = $1", [id]);
      if (link.length === 0) throw new HttpError(404, "Task not found.");
      const parentId: number | null = link[0].parent_id;
      const parentStatus =
        parentId === null
          ? null
          : (await client.query("SELECT status FROM tasks WHERE id = $1 FOR UPDATE", [parentId])).rows[0]
              ?.status;
      const { rows: locked } = await client.query(
        "SELECT status, developer_id FROM tasks WHERE id = $1 FOR UPDATE",
        [id],
      );
      if (locked.length === 0) throw new HttpError(404, "Task not found.");
      const current = locked[0];

      // Part 3: the assignee after this change must have every skill required after this change.
      const assignee: number | null = developerId !== undefined ? developerId : current.developer_id;
      if (assignee !== null && (developerId != null || skillIds)) {
        const requiredSkills = skillIds ?? (await getTaskSkillIds(client, id));
        await checkDeveloperHasSkills(client, assignee, requiredSkills);
      }

      // Checked again under the lock: the task may have been closed meanwhile.
      if (newSubtasks.length > 0 && (status ?? current.status) === "Done") {
        throw new HttpError(422, SUBTASK_OF_DONE_MESSAGE);
      }

      if (status === "Done" && current.status !== "Done") {
        // Part 4.2: every subtask (at any depth) must be Done first.
        const { rows: open } = await client.query(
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

      if (status !== undefined && status !== "Done" && parentStatus === "Done") {
        // Keeps rule 4.2 true afterwards: a Done task never has an unfinished subtask.
        throw new HttpError(
          422,
          "This subtask cannot be reopened while its parent task is Done. Please reopen the parent task first.",
        );
      }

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
      for (const sub of newSubtasks) await insertTask(client, sub, id);
    });

    req.log.info(
      {
        taskId: id,
        titleChanged: title !== undefined,
        skillIds,
        status,
        developerId,
        subtasksAdded: subtasks ? subtasks.reduce((n, t) => n + countTasks(t), 0) : undefined,
      },
      "Task updated",
    );
    res.json(await getTaskTree(db, id));
  });

  // Delete a task. Its subtasks, at every depth, are deleted with it (ON DELETE CASCADE),
  // and so are its required skills. This can't break the Done rule: removing a task never
  // leaves an unfinished subtask under a Done parent.
  router.delete("/:id", async (req, res) => {
    const id = parseId(req.params.id);
    const { rows } = await db.query(
      `WITH RECURSIVE subtree AS (
         SELECT id FROM tasks WHERE id = $1
         UNION ALL
         SELECT t.id FROM tasks t JOIN subtree s ON t.parent_id = s.id
       )
       DELETE FROM tasks WHERE id = $1 RETURNING (SELECT count(*) - 1 FROM subtree) AS subtasks`,
      [id],
    );
    if (rows.length === 0) throw new HttpError(404, "Task not found.");
    req.log.info({ taskId: id, subtasksDeleted: Number(rows[0].subtasks) }, "Task deleted");
    res.status(204).end();
  });

  return router;
}

/** Db and PoolClient both have query(), so the helpers below work in or out of a transaction. */
type Queryable = Pick<PoolClient, "query">;

/**
 * Throws unless subtasks can be added under parentId: it must exist and not be Done.
 * With lock, also locks the parent's row until the transaction ends (see Part 4.2 above).
 */
async function checkCanAddSubtasks(db: Queryable, parentId: number, { lock = false } = {}) {
  const { rows } = await db.query(`SELECT status FROM tasks WHERE id = $1${lock ? " FOR UPDATE" : ""}`, [
    parentId,
  ]);
  if (rows.length === 0) throw new HttpError(404, "Parent task not found.");
  // Keeps rule 4.2 true: a Done task never has an unfinished subtask.
  if (rows[0].status === "Done") throw new HttpError(422, SUBTASK_OF_DONE_MESSAGE);
}

async function getTaskSkillIds(db: Queryable, taskId: number): Promise<number[]> {
  const { rows } = await db.query("SELECT skill_id FROM task_skills WHERE task_id = $1", [taskId]);
  return rows.map((r) => r.skill_id);
}

/** Throws unless the developer exists and has every one of the given skills. */
async function checkDeveloperHasSkills(db: Queryable, developerId: number, skillIds: number[]) {
  const dev = await db.query("SELECT name FROM developers WHERE id = $1", [developerId]);
  if (dev.rows.length === 0) throw new HttpError(400, `Developer ${developerId} was not found.`);
  // No skills means they couldn't be identified (for example the AI was unavailable), not that
  // anyone qualifies. Assigning waits until the skills are known.
  if (skillIds.length === 0) {
    throw new HttpError(
      422,
      "This task has no required skills yet, so it cannot be assigned. Please select its skills first.",
    );
  }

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
