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
