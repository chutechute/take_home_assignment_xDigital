import { Router } from "express";
import type { Db } from "../db/pool.js";
import { HttpError, parseId } from "../errors.js";

export function skillsRouter(db: Db): Router {
  const router = Router();

  // List all skills.
  router.get("/", async (_req, res) => {
    const { rows } = await db.query("SELECT id, name FROM skills ORDER BY id");
    res.json(rows);
  });

  // One skill, with the developers who have it.
  router.get("/:id", async (req, res) => {
    const { rows } = await db.query(
      `SELECT s.id, s.name,
              COALESCE(json_agg(json_build_object('id', d.id, 'name', d.name) ORDER BY d.id)
                       FILTER (WHERE d.id IS NOT NULL), '[]') AS developers
       FROM skills s
       LEFT JOIN developer_skills ds ON ds.skill_id = s.id
       LEFT JOIN developers d ON d.id = ds.developer_id
       WHERE s.id = $1
       GROUP BY s.id`,
      [parseId(req.params.id)],
    );
    if (rows.length === 0) throw new HttpError(404, "Skill not found.");
    res.json(rows[0]);
  });

  return router;
}
