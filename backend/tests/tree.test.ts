// Unit tests for buildTree, which turns flat database rows into nested tasks.
import { describe, expect, it } from "vitest";
import { buildTree } from "../src/routes/tasks.js";

const row = (id: number, parentId: number | null) => ({
  id,
  title: `task ${id}`,
  status: "To-do" as const,
  parentId,
  developer: null,
  skills: [],
  skillsByAi: false,
});

describe("buildTree", () => {
  it("nests subtasks under their parents at any depth", () => {
    const tree = buildTree([row(1, null), row(2, 1), row(3, 2), row(4, null)]);
    expect(tree.map((t) => t.id)).toEqual([1, 4]);
    expect(tree[0].subtasks[0].id).toBe(2);
    expect(tree[0].subtasks[0].subtasks[0].id).toBe(3);
  });

  it("uses the given root when reading one task's subtree", () => {
    const tree = buildTree([row(2, 1), row(3, 2)], 2);
    expect(tree).toHaveLength(1);
    expect(tree[0].subtasks.map((t) => t.id)).toEqual([3]);
  });

  it("returns an empty list for no rows", () => {
    expect(buildTree([])).toEqual([]);
  });
});
