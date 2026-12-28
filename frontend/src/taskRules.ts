import type { Developer, Task } from "./types";

/** Only developers who have every skill the task needs can be picked. */
export function qualifiedDevelopers(task: Task, developers: Developer[]): Developer[] {
  return developers.filter((dev) =>
    task.skills.every((needed) => dev.skills.some((has) => has.id === needed.id)),
  );
}
