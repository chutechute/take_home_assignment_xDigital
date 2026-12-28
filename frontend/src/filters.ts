import type { Status, Task } from "./types";

/** The search box and filter menus above the task list and board. */
export interface Filters {
  query: string;
  status: Status | "";
  skillId: number | null;
  assignee: "" | "unassigned" | number; // "" means anyone
}

export const NO_FILTERS: Filters = { query: "", status: "", skillId: null, assignee: "" };

export function isFiltering(f: Filters): boolean {
  return f.query.trim() !== "" || f.status !== "" || f.skillId !== null || f.assignee !== "";
}

/** True when this one task (ignoring its subtasks) passes every filter. */
export function matches(task: Task, f: Filters): boolean {
  const query = f.query.trim().toLowerCase();
  if (query && !task.title.toLowerCase().includes(query)) return false;
  if (f.status && task.status !== f.status) return false;
  if (f.skillId !== null && !task.skills.some((s) => s.id === f.skillId)) return false;
  if (f.assignee === "unassigned" && task.developer) return false;
  if (typeof f.assignee === "number" && task.developer?.id !== f.assignee) return false;
  return true;
}

/**
 * For the list view: keeps tasks that match, plus the parents of matching subtasks so the
 * tree still reads correctly. `matched` holds the ids that matched themselves; the other
 * rows are only there for context and are shown faded.
 */
export function filterTree(tasks: Task[], f: Filters): { tasks: Task[]; matched: Set<number> } {
  const matched = new Set<number>();
  const visit = (list: Task[]): Task[] =>
    list.flatMap((task) => {
      const subtasks = visit(task.subtasks);
      const self = matches(task, f);
      if (self) matched.add(task.id);
      return self || subtasks.length > 0 ? [{ ...task, subtasks }] : [];
    });
  return { tasks: visit(tasks), matched };
}

/** For the board: every task and subtask as its own card, with its parent's title. */
export function flattenTasks(
  tasks: Task[],
  parentTitle: string | null = null,
): { task: Task; parentTitle: string | null }[] {
  return tasks.flatMap((task) => [{ task, parentTitle }, ...flattenTasks(task.subtasks, task.title)]);
}
