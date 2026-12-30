// Shapes of the data the backend API returns.

export interface Skill {
  id: number;
  name: string;
}

export interface Developer {
  id: number;
  name: string;
  skills: Skill[];
}

export const STATUSES = ["To-do", "In Progress", "Done"] as const;
export type Status = (typeof STATUSES)[number];

export interface Task {
  id: number;
  title: string;
  status: Status;
  parentId: number | null;
  developer: { id: number; name: string } | null;
  skills: Skill[];
  skillsByAi: boolean; // true when the skills were identified by the LLM
  subtasks: Task[];
}

/** What the create form sends: a title, optional skills, and nested subtasks. */
export interface NewTask {
  title: string;
  skillIds: number[];
  subtasks: NewTask[];
}

/** What PATCH /tasks/:id accepts: send only the fields that change. */
export interface TaskChanges {
  title?: string;
  skillIds?: number[];
  status?: Status;
  developerId?: number | null;
  /** New subtasks to add under the task, saved together with the other changes. */
  subtasks?: NewTask[];
}
