import { useState } from "react";
import { subtaskProgress } from "../taskRules";
import type { Status, Task } from "../types";
import { STATUSES } from "../types";
import Avatar from "./Avatar";
import SkillTags from "./SkillTags";

interface Card {
  task: Task;
  parentTitle: string | null;
}

interface Props {
  cards: Card[];
  onMove: (taskId: number, status: Status) => void;
}

const COLUMN_CLASS: Record<Status, string> = {
  "To-do": "column-todo",
  "In Progress": "column-progress",
  Done: "column-done",
};

/**
 * Kanban board: one column per status, and every task and subtask as its own card.
 * Cards can be dragged between columns, or moved with the menu on each card (keyboard friendly).
 */
export default function TaskBoard({ cards, onMove }: Props) {
  const [dropTarget, setDropTarget] = useState<Status | null>(null);

  return (
    <div className="board">
      {STATUSES.map((status) => {
        const column = cards.filter((c) => c.task.status === status);
        return (
          <section
            key={status}
            aria-label={status}
            className={`column ${COLUMN_CLASS[status]} ${dropTarget === status ? "is-drop-target" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDropTarget(status);
            }}
            onDragLeave={() => setDropTarget(null)}
            onDrop={(e) => {
              e.preventDefault();
              setDropTarget(null);
              const id = Number(e.dataTransfer.getData("text/plain"));
              const card = cards.find((c) => c.task.id === id);
              if (card && card.task.status !== status) onMove(id, status);
            }}
          >
            <h2 className="column-title">
              {status} <span className="column-count">{column.length}</span>
            </h2>
            {column.length === 0 && <p className="column-empty">Drop tasks here</p>}
            {column.map(({ task, parentTitle }) => (
              <BoardCard key={task.id} task={task} parentTitle={parentTitle} onMove={onMove} />
            ))}
          </section>
        );
      })}
    </div>
  );
}

function BoardCard({ task, parentTitle, onMove }: Card & { onMove: Props["onMove"] }) {
  const progress = subtaskProgress(task);
  const allSubtasksDone = task.subtasks.every((sub) => sub.status === "Done");

  return (
    <article
      className="card"
      draggable
      aria-label={task.title}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", String(task.id));
        e.dataTransfer.effectAllowed = "move";
      }}
    >
      {parentTitle && <div className="card-parent">Subtask of {parentTitle}</div>}
      <div className="card-title">{task.title}</div>
      <SkillTags skills={task.skills} byAi={task.skillsByAi} />
      {progress.total > 0 && (
        <div className="progress">
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
          <span>
            {progress.done}/{progress.total} subtasks
          </span>
        </div>
      )}
      <div className="card-footer">
        <Avatar id={task.developer?.id} name={task.developer?.name} />
        <span className="card-assignee">{task.developer?.name ?? "Unassigned"}</span>
        <select
          className="move-select"
          aria-label={`Move ${task.title}`}
          value={task.status}
          onChange={(e) => onMove(task.id, e.target.value as Status)}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s} disabled={s === "Done" && !allSubtasksDone}>
              {s === "Done" && !allSubtasksDone ? "Done (finish subtasks first)" : s}
            </option>
          ))}
        </select>
      </div>
    </article>
  );
}
