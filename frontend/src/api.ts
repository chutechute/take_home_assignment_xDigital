import type { Developer, NewTask, Skill, Status, Task } from "./types";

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
  createTask: (task: NewTask) =>
    request<Task>("/tasks", { method: "POST", body: JSON.stringify(task) }),
  updateTask: (id: number, changes: { status?: Status; developerId?: number | null }) =>
    request<Task>(`/tasks/${id}`, { method: "PATCH", body: JSON.stringify(changes) }),
};
