import type { Developer, Task } from "./types";

/** Only developers who have every skill the task needs can be picked. */
export function qualifiedDevelopers(task: Task, developers: Developer[]): Developer[] {
  // No skills means they aren't known yet (for example the AI was unavailable), so nobody
  // qualifies until they are picked. The backend refuses the assignment too.
  if (task.skills.length === 0) return [];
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

/** Counts the tasks in a tree (the task itself included) that have no skills. */
export function countWithoutSkills(task: Task): number {
  return (
    (task.skills.length === 0 ? 1 : 0) + task.subtasks.reduce((n, sub) => n + countWithoutSkills(sub), 0)
  );
}

/** Tells the user that the AI couldn't pick skills for some tasks, and what to do. */
export function missingSkillsNotice(count: number): string {
  return `Saved, but the skills of ${count === 1 ? "1 task" : `${count} tasks`} could not be identified automatically. Use the edit button to pick them before assigning.`;
}
