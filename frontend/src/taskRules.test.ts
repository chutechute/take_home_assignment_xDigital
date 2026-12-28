// Unit tests for the rules the task list uses to filter developers and count tasks.
import { describe, expect, it } from "vitest";
import { countByStatus, qualifiedDevelopers, subtaskProgress, withStatus, workload } from "./taskRules";
import type { Developer, Skill, Task } from "./types";

const FRONTEND: Skill = { id: 1, name: "Frontend" };
const BACKEND: Skill = { id: 2, name: "Backend" };
const developers: Developer[] = [
  { id: 1, name: "Alice", skills: [FRONTEND] },
  { id: 2, name: "Bob", skills: [BACKEND] },
  { id: 3, name: "Carol", skills: [FRONTEND, BACKEND] },
  { id: 4, name: "Dave", skills: [BACKEND] },
];

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: 1,
    title: "t",
    status: "To-do",
    skillsByAi: false,
    parentId: null,
    developer: null,
    skills: [],
    subtasks: [],
    ...overrides,
  };
}
const names = (devs: Developer[]) => devs.map((d) => d.name);

describe("qualifiedDevelopers", () => {
  it("matches the brief's examples", () => {
    expect(names(qualifiedDevelopers(task({ skills: [FRONTEND] }), developers))).toEqual(["Alice", "Carol"]);
    expect(names(qualifiedDevelopers(task({ skills: [BACKEND] }), developers))).toEqual([
      "Bob",
      "Carol",
      "Dave",
    ]);
    expect(names(qualifiedDevelopers(task({ skills: [FRONTEND, BACKEND] }), developers))).toEqual(["Carol"]);
  });

  it("allows everyone when the task needs no skills", () => {
    expect(qualifiedDevelopers(task(), developers)).toHaveLength(4);
  });
});

describe("subtaskProgress", () => {
  it("counts subtasks at every depth", () => {
    const tree = task({
      subtasks: [task({ status: "Done", subtasks: [task({ status: "To-do" })] }), task({ status: "Done" })],
    });
    expect(subtaskProgress(tree)).toEqual({ done: 2, total: 3 });
  });

  it("is zero for a task without subtasks", () => {
    expect(subtaskProgress(task())).toEqual({ done: 0, total: 0 });
  });
});

describe("countByStatus", () => {
  it("counts tasks and subtasks by status and assignment", () => {
    const counts = countByStatus([
      task({ status: "In Progress", developer: developers[0], subtasks: [task({ status: "Done" })] }),
      task(),
    ]);
    expect(counts).toEqual({ all: 3, "To-do": 1, "In Progress": 1, Done: 1, unassigned: 2 });
  });

  it("is all zeros for no tasks", () => {
    expect(countByStatus([])).toEqual({ all: 0, "To-do": 0, "In Progress": 0, Done: 0, unassigned: 0 });
  });
});

describe("withStatus", () => {
  it("changes one task's status at any depth and leaves the original alone", () => {
    const tree = [task({ subtasks: [task({ id: 2 })] })];
    const moved = withStatus(tree, 2, "Done");
    expect(moved[0].subtasks[0].status).toBe("Done");
    expect(tree[0].subtasks[0].status).toBe("To-do");
  });
});

describe("workload", () => {
  it("counts open and done tasks per developer, subtasks included", () => {
    const alice = { id: 1, name: "Alice" };
    const tree = [
      task({ developer: alice, subtasks: [task({ id: 2, developer: alice, status: "Done" })] }),
      task({ id: 3 }),
    ];
    expect(workload(tree).get(1)).toEqual({ open: 1, done: 1 });
    expect(workload(tree).has(2)).toBe(false);
  });
});
