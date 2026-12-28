import type { Skill } from "../types";
import { newDraft, type DraftTask } from "./draftTask";

interface Props {
  draft: DraftTask;
  label: string; // "1", "1.1", "1.1.2", …
  skills: Skill[];
  onChange: (draft: DraftTask) => void;
  onRemove?: () => void; // only subtasks can be removed
}

/**
 * The form for one task. It renders itself again for each subtask, so subtasks
 * can be nested as deep as needed. Changes flow up through onChange: a child
 * hands its new version to the parent, which puts it into its own subtasks list.
 */
export default function TaskFormNode({ draft, label, skills, onChange, onRemove }: Props) {
  function toggleSkill(skillId: number) {
    const skillIds = draft.skillIds.includes(skillId)
      ? draft.skillIds.filter((id) => id !== skillId)
      : [...draft.skillIds, skillId];
    onChange({ ...draft, skillIds });
  }

  function updateSubtask(changed: DraftTask) {
    onChange({ ...draft, subtasks: draft.subtasks.map((s) => (s.key === changed.key ? changed : s)) });
  }

  function removeSubtask(key: number) {
    onChange({ ...draft, subtasks: draft.subtasks.filter((s) => s.key !== key) });
  }

  return (
    <div className="task-node">
      <div className="task-node-box">
        <div className="task-node-header">
          <strong>{label === "1" ? "Task" : `Subtask ${label}`}</strong>
          <span className="spacer" />
          <button
            type="button"
            onClick={() => onChange({ ...draft, subtasks: [...draft.subtasks, newDraft()] })}
          >
            Add Subtask
          </button>
          {onRemove && (
            <button type="button" className="secondary" onClick={onRemove}>
              Remove
            </button>
          )}
        </div>

        <label className="field">
          Title
          <textarea
            aria-label={`Title of task ${label}`}
            rows={2}
            value={draft.title}
            placeholder="As a …, I want … so that …"
            onChange={(e) => onChange({ ...draft, title: e.target.value })}
          />
        </label>

        <fieldset className="skills">
          <legend>Required skills</legend>
          {skills.map((skill) => (
            <label key={skill.id}>
              <input
                type="checkbox"
                checked={draft.skillIds.includes(skill.id)}
                onChange={() => toggleSkill(skill.id)}
              />
              {skill.name}
            </label>
          ))}
          {draft.skillIds.length === 0 && <span className="hint">None picked: AI will identify them</span>}
        </fieldset>
      </div>

      {draft.subtasks.map((sub, i) => (
        <TaskFormNode
          key={sub.key}
          draft={sub}
          label={`${label}.${i + 1}`}
          skills={skills}
          onChange={updateSubtask}
          onRemove={() => removeSubtask(sub.key)}
        />
      ))}
    </div>
  );
}
