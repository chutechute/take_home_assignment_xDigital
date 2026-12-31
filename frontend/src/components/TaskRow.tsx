import { useState } from "react";
import { qualifiedDevelopers, subtaskProgress } from "../taskRules";
import type { Developer, Skill, Status, Task, TaskChanges } from "../types";
import { STATUSES } from "../types";
import Avatar from "./Avatar";
import Icon from "./Icon";
import SkillTags from "./SkillTags";
import TaskEditor from "./TaskEditor";

interface Props {
  task: Task;
  depth: number; // 0 for a top-level task, 1 for its subtasks, and so on
  developers: Developer[];
  skills: Skill[];
  onUpdate: (taskId: number, changes: TaskChanges) => Promise<boolean>;
  /** Saves an edit from the editor; resolves to the backend's refusal message, or null. */
  onEdit: (taskId: number, changes: TaskChanges) => Promise<string | null>;
  onDelete: (taskId: number) => Promise<string | null>;
  /** While filtering: the ids that match. Other rows are only shown as context, faded. */
  matched?: Set<number>;
  /** The unfiltered tasks by id, so progress and the Done rule count every subtask, even hidden ones. */
  fullTasks?: Map<number, Task>;
}

// Indentation stops growing after this depth, so very deep subtasks stay readable; deeper rows
// show their level instead.
const MAX_INDENT_DEPTH = 6;
const indent = (depth: number) => Math.min(depth, MAX_INDENT_DEPTH) * 26;

const STATUS_CLASS: Record<Status, string> = {
  "To-do": "status-todo",
  "In Progress": "status-progress",
  Done: "status-done",
};

/** One row for a task, followed by rows for its subtasks (rendered recursively). */
export default function TaskRow({
  task,
  depth,
  developers,
  skills,
  onUpdate,
  onEdit,
  onDelete,
  matched,
  fullTasks,
}: Props) {
  const [expanded, setExpanded] = useState(true);
  const [editing, setEditing] = useState(false);
  const hasSubtasks = task.subtasks.length > 0;
  const full = fullTasks?.get(task.id) ?? task;
  const progress = subtaskProgress(full);
  const allSubtasksDone = full.subtasks.every((sub) => sub.status === "Done");
  const assignable = qualifiedDevelopers(task, developers);

  return (
    <>
      <div
        className={`task-row ${depth > 0 ? "is-subtask" : ""} ${matched && !matched.has(task.id) ? "is-context" : ""}`}
        role="row"
      >
        <div className="cell-title" role="cell" style={{ paddingLeft: `${indent(depth)}px` }}>
          {hasSubtasks ? (
            <button
              type="button"
              className="expander"
              aria-expanded={expanded}
              aria-label={`${expanded ? "Hide" : "Show"} subtasks of ${task.title}`}
              onClick={() => setExpanded(!expanded)}
            >
              <Icon name={expanded ? "chevronDown" : "chevronRight"} size={14} />
            </button>
          ) : (
            <span className="expander-spacer">{depth > 0 ? "↳" : ""}</span>
          )}
          {depth > MAX_INDENT_DEPTH && (
            <span className="depth-badge" title={`Subtask level ${depth}`}>
              L{depth}
            </span>
          )}
          <div className="title-block">
            <div className="task-title">
              {task.title}
              <button
                type="button"
                className="edit-button"
                aria-label={`Edit ${task.title}`}
                onClick={() => setEditing(true)}
              >
                <Icon name="pencil" size={13} />
              </button>
            </div>
            {progress.total > 0 && (
              <div className="progress">
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${(progress.done / progress.total) * 100}%` }}
                  />
                </div>
                <span>
                  {progress.done} of {progress.total} subtasks done
                </span>
              </div>
            )}
          </div>
        </div>

        <div role="cell">
          <SkillTags skills={task.skills} byAi={task.skillsByAi} />
        </div>

        <div role="cell">
          <select
            className={`pill-select ${STATUS_CLASS[task.status]}`}
            aria-label={`Status of ${task.title}`}
            value={task.status}
            onChange={(e) => onUpdate(task.id, { status: e.target.value as Status })}
          >
            {STATUSES.map((status) => (
              <option
                key={status}
                value={status}
                // Matches the backend rule: Done only when every subtask is Done.
                disabled={status === "Done" && !allSubtasksDone}
              >
                {status === "Done" && !allSubtasksDone ? "Done (finish subtasks first)" : status}
              </option>
            ))}
          </select>
        </div>

        <div role="cell" className="cell-assignee">
          <Avatar id={task.developer?.id} name={task.developer?.name} />
          <select
            className="plain-select"
            aria-label={`Assignee of ${task.title}`}
            value={task.developer?.id ?? ""}
            // Assigning waits until the task's skills are known (the backend enforces this too).
            disabled={task.skills.length === 0 && !task.developer}
            title={task.skills.length === 0 ? "Pick the task's skills before assigning it" : undefined}
            onChange={(e) =>
              onUpdate(task.id, { developerId: e.target.value ? Number(e.target.value) : null })
            }
          >
            <option value="">Unassigned</option>
            {/* The current assignee always shows, even if they no longer qualify (for example
                data saved before a rule changed), so the menu never shows the wrong name. */}
            {task.developer && !assignable.some((dev) => dev.id === task.developer?.id) && (
              <option value={task.developer.id}>{task.developer.name}</option>
            )}
            {assignable.map((dev) => (
              <option key={dev.id} value={dev.id}>
                {dev.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {editing && (
        <div className="task-row-editor" role="row" style={{ paddingLeft: `${20 + indent(depth) + 26}px` }}>
          <div role="cell">
            <TaskEditor
              task={task}
              skills={skills}
              onSave={(changes) => onEdit(task.id, changes)}
              onDelete={() => onDelete(task.id)}
              onCancel={() => setEditing(false)}
            />
          </div>
        </div>
      )}

      {expanded &&
        task.subtasks.map((sub) => (
          <TaskRow
            key={sub.id}
            task={sub}
            depth={depth + 1}
            developers={developers}
            skills={skills}
            onUpdate={onUpdate}
            onEdit={onEdit}
            onDelete={onDelete}
            matched={matched}
            fullTasks={fullTasks}
          />
        ))}
    </>
  );
}
