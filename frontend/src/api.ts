import type { Developer, NewTask, Skill, Task, TaskChanges } from "./types";

/** Calls the backend and returns the JSON body, or throws the API's error message. */
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: { "Content-Type": "application/json" },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error ?? `Request failed (${response.status})`);
  }
  return body as T;
}

export const api = {
  getTasks: () => request<Task[]>("/tasks"),
  getDevelopers: () => request<Developer[]>("/developers"),
  getSkills: () => request<Skill[]>("/skills"),
  createTask: (task: NewTask) => request<Task>("/tasks", { method: "POST", body: JSON.stringify(task) }),
  /** Adds new subtasks under an existing task, all in one request. */
  createSubtasks: (parentId: number, subtasks: NewTask[]) =>
    request<Task>(`/tasks/${parentId}/subtasks`, { method: "POST", body: JSON.stringify({ subtasks }) }),
  /** Deletes a task and all its subtasks. */
  deleteTask: (id: number) => request<null>(`/tasks/${id}`, { method: "DELETE" }),
  updateTask: (id: number, changes: TaskChanges) =>
    request<Task>(`/tasks/${id}`, { method: "PATCH", body: JSON.stringify(changes) }),
};
