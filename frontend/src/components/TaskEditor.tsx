import { useState, type FormEvent } from "react";
import type { Skill, Task, TaskChanges } from "../types";
import { Sparkle } from "./Icon";
import SkillPicker from "./SkillPicker";

interface Props {
  task: Task;
  skills: Skill[];
  onSave: (changes: TaskChanges) => Promise<boolean>; // true when the backend accepted it
  onCancel: () => void;
}

/** Inline form to fix a task's title or required skills (for example, a wrong AI pick). */
export default function TaskEditor({ task, skills, onSave, onCancel }: Props) {
  const [title, setTitle] = useState(task.title);
  const [skillIds, setSkillIds] = useState(task.skills.map((s) => s.id));
  const [saving, setSaving] = useState(false);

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
    if (Object.keys(changes).length === 0) return onCancel();

    setSaving(true);
    const ok = await onSave(changes);
    setSaving(false);
    if (ok) onCancel();
  }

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
      <div className="editor-actions">
        <button type="button" className="button button-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button button-primary" disabled={saving || invalid}>
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
