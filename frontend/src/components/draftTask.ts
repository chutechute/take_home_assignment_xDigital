import type { NewTask } from "../types";

/** A task being written in the form. `key` only exists so React can track list items. */
export interface DraftTask {
  key: number;
  title: string;
  skillIds: number[];
  subtasks: DraftTask[];
}

let nextKey = 1;
export function newDraft(): DraftTask {
  return { key: nextKey++, title: "", skillIds: [], subtasks: [] };
}

/** Drops the React-only `key`, giving the shape the API expects. */
export function toNewTask({ title, skillIds, subtasks }: DraftTask): NewTask {
  return { title: title.trim(), skillIds, subtasks: subtasks.map(toNewTask) };
}

export function hasEmptyTitle(draft: DraftTask): boolean {
  return draft.title.trim() === "" || draft.subtasks.some(hasEmptyTitle);
}
