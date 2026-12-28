import type { Developer, Task } from "./types";

/** Only developers who have every skill the task needs can be picked. */
export function qualifiedDevelopers(task: Task, developers: Developer[]): Developer[] {
  return developers.filter((dev) =>
    task.skills.every((needed) => dev.skills.some((has) => has.id === needed.id)),
  );
}

/** Counts all subtasks at every depth, and how many of them are Done. */
export function subtaskProgress(task: Task): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const sub of task.subtasks) {
    const inner = subtaskProgress(sub);
    total += 1 + inner.total;
    done += (sub.status === "Done" ? 1 : 0) + inner.done;
  }
  return { done, total };
}

/** Counts every task (subtasks included) by status, and how many are unassigned, for the summary cards. */
export function countByStatus(tasks: Task[]): Record<string, number> {
  const counts: Record<string, number> = { all: 0, "To-do": 0, "In Progress": 0, Done: 0, unassigned: 0 };
  const visit = (task: Task) => {
    counts.all += 1;
    if (!task.developer) counts.unassigned += 1;
    counts[task.status] += 1;
    task.subtasks.forEach(visit);
  };
  tasks.forEach(visit);
  return counts;
}

/** A copy of the tree with one task's status changed, used to move a board card at once. */
export function withStatus(tasks: Task[], taskId: number, status: Task["status"]): Task[] {
  return tasks.map((task) =>
    task.id === taskId
      ? { ...task, status }
      : { ...task, subtasks: withStatus(task.subtasks, taskId, status) },
  );
}

/** How many open (To-do or In Progress) and Done tasks each developer has, subtasks included. */
export function workload(tasks: Task[]): Map<number, { open: number; done: number }> {
  const result = new Map<number, { open: number; done: number }>();
  const visit = (task: Task) => {
    if (task.developer) {
      const entry = result.get(task.developer.id) ?? { open: 0, done: 0 };
      if (task.status === "Done") entry.done += 1;
      else entry.open += 1;
      result.set(task.developer.id, entry);
    }
    task.subtasks.forEach(visit);
  };
  tasks.forEach(visit);
  return result;
}
