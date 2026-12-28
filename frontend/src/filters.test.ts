// Unit tests for the search and filter rules.
import { describe, expect, it } from "vitest";
import { filterTree, flattenTasks, isFiltering, matches, NO_FILTERS } from "./filters";
import type { Task } from "./types";

const FRONTEND = { id: 1, name: "Frontend" };
const BACKEND = { id: 2, name: "Backend" };
function task(id: number, overrides: Partial<Task> = {}): Task {
  return {
    id,
    title: `task ${id}`,
    status: "To-do",
    skillsByAi: false,
    parentId: null,
    developer: null,
    skills: [],
    subtasks: [],
    ...overrides,
  };
}
const tree = [
  task(1, {
    title: "Profile page",
    skills: [FRONTEND],
    developer: { id: 1, name: "Alice" },
    subtasks: [task(2, { title: "Upload API", skills: [BACKEND], status: "Done", parentId: 1 })],
  }),
  task(3, { title: "Rate limit", skills: [BACKEND] }),
];

describe("matches", () => {
  it("searches titles without caring about case", () => {
    expect(matches(tree[0], { ...NO_FILTERS, query: "PROFILE" })).toBe(true);
    expect(matches(tree[1], { ...NO_FILTERS, query: "profile" })).toBe(false);
  });

  it("filters by status, skill, a developer, or unassigned", () => {
    expect(matches(tree[0], { ...NO_FILTERS, status: "Done" })).toBe(false);
    expect(matches(tree[1], { ...NO_FILTERS, skillId: 2 })).toBe(true);
    expect(matches(tree[0], { ...NO_FILTERS, assignee: 1 })).toBe(true);
    expect(matches(tree[0], { ...NO_FILTERS, assignee: "unassigned" })).toBe(false);
    expect(matches(tree[1], { ...NO_FILTERS, assignee: "unassigned" })).toBe(true);
  });
});

describe("filterTree", () => {
  it("keeps a matching subtask's parent for context, but doesn't count it as a match", () => {
    const result = filterTree(tree, { ...NO_FILTERS, status: "Done" });
    expect(result.tasks.map((t) => t.id)).toEqual([1]);
    expect(result.tasks[0].subtasks.map((t) => t.id)).toEqual([2]);
    expect([...result.matched]).toEqual([2]);
  });

  it("keeps everything with no filters", () => {
    expect(filterTree(tree, NO_FILTERS).matched.size).toBe(3);
    expect(isFiltering(NO_FILTERS)).toBe(false);
  });
});

describe("flattenTasks", () => {
  it("lists subtasks as their own cards with the parent's title", () => {
    expect(flattenTasks(tree).map((c) => [c.task.id, c.parentTitle])).toEqual([
      [1, null],
      [2, "Profile page"],
      [3, null],
    ]);
  });
});
