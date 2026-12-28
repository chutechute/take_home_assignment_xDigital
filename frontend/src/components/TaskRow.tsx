import { useState } from "react";
import { qualifiedDevelopers, subtaskProgress } from "../taskRules";
import type { Developer, Status, Task } from "../types";
import { STATUSES } from "../types";
import Avatar from "./Avatar";
import Icon from "./Icon";
import SkillTags from "./SkillTags";

interface Props {
  task: Task;
  depth: number; // 0 for a top-level task, 1 for its subtasks, and so on
  developers: Developer[];
  onUpdate: (taskId: number, changes: { status?: Status; developerId?: number | null }) => void;
}

const STATUS_CLASS: Record<Status, string> = {
  "To-do": "status-todo",
  "In Progress": "status-progress",
  Done: "status-done",
};

/** One row for a task, followed by rows for its subtasks (rendered recursively). */
export default function TaskRow({ task, depth, developers, onUpdate }: Props) {
  const [expanded, setExpanded] = useState(true);
  const hasSubtasks = task.subtasks.length > 0;
  const progress = subtaskProgress(task);
  const allSubtasksDone = task.subtasks.every((sub) => sub.status === "Done");

  return (
    <>
      <div className={`task-row ${depth > 0 ? "is-subtask" : ""}`} role="row">
        <div className="cell-title" role="cell" style={{ paddingLeft: `${depth * 26}px` }}>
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
          <div>
            <div className="task-title">{task.title}</div>
            {hasSubtasks && (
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
            onChange={(e) =>
              onUpdate(task.id, { developerId: e.target.value ? Number(e.target.value) : null })
            }
          >
            <option value="">Unassigned</option>
            {qualifiedDevelopers(task, developers).map((dev) => (
              <option key={dev.id} value={dev.id}>
                {dev.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {expanded &&
        task.subtasks.map((sub) => (
          <TaskRow key={sub.id} task={sub} depth={depth + 1} developers={developers} onUpdate={onUpdate} />
        ))}
    </>
  );
}
