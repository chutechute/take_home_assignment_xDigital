import type { Skill } from "../types";
import { newDraft, type DraftTask } from "./draftTask";
import Icon, { Sparkle } from "./Icon";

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
  const isSubtask = onRemove !== undefined;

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
    <div className={`node ${isSubtask ? "node-child" : ""}`}>
      <div className="node-card">
        <div className="node-header">
          <span className="node-number">{label}</span>
          <span className="node-kind">{isSubtask ? "Subtask" : "Task"}</span>
          <span className="spacer" />
          <button
            type="button"
            className="button button-secondary"
            onClick={() => onChange({ ...draft, subtasks: [...draft.subtasks, newDraft()] })}
          >
            <Icon name="plus" size={14} /> Add subtask
          </button>
          {onRemove && (
            <button
              type="button"
              className="icon-button"
              aria-label={`Remove subtask ${label}`}
              onClick={onRemove}
            >
              <Icon name="close" size={14} />
            </button>
          )}
        </div>

        <label className="field-label" htmlFor={`title-${draft.key}`}>
          Title
        </label>
        <textarea
          id={`title-${draft.key}`}
          className="input"
          aria-label={`Title of task ${label}`}
          rows={2}
          maxLength={500}
          value={draft.title}
          placeholder="As a …, I want … so that …"
          onChange={(e) => onChange({ ...draft, title: e.target.value })}
        />

        <fieldset className="skill-picker">
          <legend className="field-label">Skills</legend>
          {skills.map((skill) => {
            const checked = draft.skillIds.includes(skill.id);
            return (
              <label key={skill.id} className={`chip ${checked ? "chip-on" : ""}`}>
                <input
                  type="checkbox"
                  className="visually-hidden"
                  checked={checked}
                  onChange={() => toggleSkill(skill.id)}
                />
                <Icon name={checked ? "check" : "plus"} size={12} />
                {skill.name}
              </label>
            );
          })}
          {draft.skillIds.length === 0 && (
            <span className="ai-hint">
              <Sparkle size={12} /> AI will pick skills on save
            </span>
          )}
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
