import type { Developer, Status, Task } from "../types";
import { STATUSES } from "../types";
import { qualifiedDevelopers } from "../taskRules";

interface Props {
  task: Task;
  depth: number; // 0 for a top-level task, 1 for its subtasks, and so on
  developers: Developer[];
  onUpdate: (taskId: number, changes: { status?: Status; developerId?: number | null }) => void;
}

/** One table row for a task, followed by rows for its subtasks (rendered recursively). */
export default function TaskRow({ task, depth, developers, onUpdate }: Props) {
  const allSubtasksDone = task.subtasks.every((sub) => sub.status === "Done");

  return (
    <>
      <tr>
        <td style={{ paddingLeft: `${0.75 + depth * 1.5}rem` }}>
          {depth > 0 && <span className="subtask-mark">↳ </span>}
          {task.title}
        </td>
        <td>{task.skills.length ? task.skills.map((s) => s.name).join(", ") : "—"}</td>
        <td>
          <select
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
                {status}
              </option>
            ))}
          </select>
        </td>
        <td>
          <select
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
        </td>
      </tr>
      {task.subtasks.map((sub) => (
        <TaskRow key={sub.id} task={sub} depth={depth + 1} developers={developers} onUpdate={onUpdate} />
      ))}
    </>
  );
}
