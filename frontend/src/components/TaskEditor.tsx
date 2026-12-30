import { useState, type FormEvent } from "react";
import type { NewTask, Skill, Task, TaskChanges } from "../types";
import { hasEmptyTitle, newDraft, toNewTask, type DraftTask } from "./draftTask";
import Icon, { Sparkle } from "./Icon";
import SkillPicker from "./SkillPicker";
import TaskFormNode from "./TaskFormNode";

interface Props {
  task: Task;
  skills: Skill[];
  // Both resolve to the backend's message when it refuses, or null when it saved.
  onSave: (changes: TaskChanges) => Promise<string | null>;
  onAddSubtasks: (subtasks: NewTask[]) => Promise<string | null>;
  onDelete: () => Promise<string | null>;
  onCancel: () => void;
}

/**
 * Inline form to fix a task's title or required skills (for example, a wrong AI pick),
 * and to add new subtasks under it.
 */
export default function TaskEditor({ task, skills, onSave, onAddSubtasks, onDelete, onCancel }: Props) {
  const [title, setTitle] = useState(task.title);
  const [skillIds, setSkillIds] = useState(task.skills.map((s) => s.id));
  const [newSubtasks, setNewSubtasks] = useState<DraftTask[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const subtaskCount = countSubtasks(task);

  async function handleDelete() {
    setSaving(true);
    const refused = await onDelete();
    setSaving(false);
    if (refused) {
      setError(refused);
      setConfirmingDelete(false);
    }
    // On success the task (and this editor) disappear from the list.
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    // Send only what changed.
    const changes: TaskChanges = {};
    if (title.trim() !== task.title) changes.title = title.trim();
    const before = task.skills.map((s) => s.id).sort();
    if ([...skillIds].sort().join() !== before.join()) changes.skillIds = skillIds;
    // No skills selected means "let AI choose them from the title" (sent as an empty list),
    // also when only the title changed.
    if (skillIds.length === 0 && changes.title !== undefined) changes.skillIds = [];
    if (newSubtasks.some(hasEmptyTitle)) {
      setError("Please enter a title for every new subtask.");
      return;
    }
    if (Object.keys(changes).length === 0 && newSubtasks.length === 0) return onCancel();

    setError("");
    setSaving(true);
    // A refusal (for example a title the AI flags) is shown here in the form, next to what
    // the user typed, not at the top of the page where they may not see it.
    const refused = Object.keys(changes).length > 0 ? await onSave(changes) : null;
    if (refused) {
      setError(refused);
      return setSaving(false);
    }
    // All new subtasks are saved in one request: either all of them are added, or none are
    // and the form keeps them (with the reason shown above the list) to fix and save again.
    if (newSubtasks.length > 0) {
      const refusedSubtasks = await onAddSubtasks(newSubtasks.map(toNewTask));
      if (refusedSubtasks) {
        setError(refusedSubtasks);
        return setSaving(false);
      }
      setNewSubtasks([]);
    }
    setSaving(false);
    onCancel();
  }

  const canAddSubtasks = task.status !== "Done";

  const invalid = title.trim() === "";

  return (
    <form className="task-editor" onSubmit={handleSubmit} aria-label={`Edit ${task.title}`}>
      <label className="field-label" htmlFor={`edit-title-${task.id}`}>
        Title
      </label>
      <textarea
        id={`edit-title-${task.id}`}
        className="input"
        rows={2}
        maxLength={500}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="skill-picker">
        <span className="field-label">Skills</span>
        <SkillPicker skills={skills} selected={skillIds} onChange={setSkillIds} />
        {skillIds.length === 0 && (
          <span className="ai-hint">
            <Sparkle size={12} /> No skills selected: AI will choose them from the title
          </span>
        )}
      </div>
      {skillIds.length === 0 && (
        <p className="disclaimer">
          <Sparkle size={12} /> AI can make mistakes. Check the skills it picks, and edit them if needed.
        </p>
      )}
      <div className="editor-subtasks">
        <span className="field-label">New subtasks</span>
        {newSubtasks.map((draft, i) => (
          <TaskFormNode
            key={draft.key}
            draft={draft}
            label={`+${i + 1}`}
            skills={skills}
            onChange={(changed) =>
              setNewSubtasks(newSubtasks.map((d) => (d.key === changed.key ? changed : d)))
            }
            onRemove={() => setNewSubtasks(newSubtasks.filter((d) => d.key !== draft.key))}
          />
        ))}
        {canAddSubtasks ? (
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setNewSubtasks([...newSubtasks, newDraft()])}
          >
            <Icon name="plus" size={14} /> Add subtask
          </button>
        ) : (
          <span className="muted">Reopen this task to add subtasks.</span>
        )}
      </div>
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      {confirmingDelete ? (
        // A second step, so a task (and its subtasks) can't be deleted by one stray click.
        <div className="delete-confirm" role="group" aria-label="Confirm delete">
          <span>
            Delete this task
            {subtaskCount > 0 && ` and its ${subtaskCount === 1 ? "subtask" : `${subtaskCount} subtasks`}`}?
            This can't be undone.
          </span>
          <button type="button" className="button button-ghost" onClick={() => setConfirmingDelete(false)}>
            Keep it
          </button>
          <button type="button" className="button button-danger" disabled={saving} onClick={handleDelete}>
            <Icon name="trash" size={14} /> Delete
          </button>
        </div>
      ) : (
        <div className="editor-actions">
          <button
            type="button"
            className="button button-ghost button-delete"
            onClick={() => setConfirmingDelete(true)}
          >
            <Icon name="trash" size={14} /> Delete task
          </button>
          <button type="button" className="button button-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="button button-primary" disabled={saving || invalid}>
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      )}
    </form>
  );
}

/** How many subtasks, at every depth, a task has. */
function countSubtasks(task: Task): number {
  return task.subtasks.reduce((sum, sub) => sum + 1 + countSubtasks(sub), 0);
}
