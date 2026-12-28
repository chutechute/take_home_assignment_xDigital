import { Router } from "express";
import type { Db } from "../db/pool.js";
import { HttpError, parseId } from "../errors.js";

// Each developer with their skills as a JSON array, e.g. [{ "id": 1, "name": "Frontend" }].
const DEVELOPER_SQL = `
  SELECT d.id, d.name,
         COALESCE(json_agg(json_build_object('id', s.id, 'name', s.name) ORDER BY s.id)
                  FILTER (WHERE s.id IS NOT NULL), '[]') AS skills
  FROM developers d
  LEFT JOIN developer_skills ds ON ds.developer_id = d.id
  LEFT JOIN skills s ON s.id = ds.skill_id`;

export function developersRouter(db: Db): Router {
  const router = Router();

  // List all developers with their skills.
  router.get("/", async (_req, res) => {
    const { rows } = await db.query(`${DEVELOPER_SQL} GROUP BY d.id ORDER BY d.id`);
    res.json(rows);
  });

  // One developer with their skills and the tasks assigned to them.
  router.get("/:id", async (req, res) => {
    const id = parseId(req.params.id);
    const { rows } = await db.query(`${DEVELOPER_SQL} WHERE d.id = $1 GROUP BY d.id`, [id]);
    if (rows.length === 0) throw new HttpError(404, "Developer not found");
    const tasks = await db.query(
      "SELECT id, title, status, parent_id AS \"parentId\" FROM tasks WHERE developer_id = $1 ORDER BY id",
      [id],
    );
    res.json({ ...rows[0], tasks: tasks.rows });
  });

  return router;
}
