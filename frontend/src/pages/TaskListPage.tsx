import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import Icon from "../components/Icon";
import FilterBar from "../components/FilterBar";
import TaskBoard from "../components/TaskBoard";
import TaskRow from "../components/TaskRow";
import { filterTree, flattenTasks, isFiltering, matches, NO_FILTERS, type Filters } from "../filters";
import { countByStatus, withStatus } from "../taskRules";
import type { Developer, NewTask, Skill, Status, Task, TaskChanges } from "../types";

export default function TaskListPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [developers, setDevelopers] = useState<Developer[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [view, setView] = useState<"list" | "board">("list");

  // Load tasks and developers once, when the page opens.
  useEffect(() => {
    Promise.all([api.getTasks(), api.getDevelopers(), api.getSkills()])
      .then(([tasks, developers, skills]) => {
        setTasks(tasks);
        setDevelopers(developers);
        setSkills(skills);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  /**
   * Sends a change to the backend, then reloads the list so it matches the database.
   * Returns false (and shows the backend's message) if the change was refused.
   */
  async function update(taskId: number, changes: TaskChanges): Promise<boolean> {
    setError("");
    try {
      await api.updateTask(taskId, changes);
      setTasks(await api.getTasks());
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    }
  }

  /** Adds a new subtask (with its own subtasks, if any) under an existing task, then reloads. */
  async function addSubtask(parentId: number, subtask: NewTask): Promise<boolean> {
    setError("");
    try {
      await api.createTask(subtask, parentId);
      setTasks(await api.getTasks());
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    }
  }

  /**
   * Moves a board card straight away, then saves. If the backend refuses (for example a parent
   * whose subtasks aren't Done), the card snaps back and the reason is shown.
   */
  async function move(taskId: number, status: Status) {
    const before = tasks;
    setTasks(withStatus(tasks, taskId, status));
    if (!(await update(taskId, { status }))) setTasks(before);
  }

  const counts = countByStatus(tasks);
  const filtering = isFiltering(filters);
  const visible = filterTree(tasks, filters);
  const fullTasks = new Map(flattenTasks(tasks).map(({ task }) => [task.id, task]));
  const cards = flattenTasks(tasks).filter((card) => matches(card.task, filters));
  // Each summary card is also a quick filter. All tasks, To-do, In progress and Done pick the status
  // (All tasks means any status); Unassigned is a separate toggle that combines with any of them.
  const stats: { label: string; value: number; tone: string; active: boolean; apply: () => Filters }[] = [
    {
      label: "All tasks",
      value: counts.all,
      tone: "all",
      active: filters.status === "",
      apply: () => ({ ...filters, status: "" }),
    },
    ...(
      [
        ["To-do", "To-do", "todo"],
        ["In progress", "In Progress", "progress"],
        ["Done", "Done", "done"],
      ] as const
    ).map(([label, status, tone]) => ({
      label,
      value: counts[status],
      tone,
      active: filters.status === status,
      apply: (): Filters => ({ ...filters, status: filters.status === status ? "" : status }),
    })),
    {
      label: "Unassigned",
      value: counts.unassigned,
      tone: "unassigned",
      active: filters.assignee === "unassigned",
      apply: () => ({ ...filters, assignee: filters.assignee === "unassigned" ? "" : "unassigned" }),
    },
  ];

  return (
    <>
      <section className="hero">
        <div className="page-header">
          <div>
            <h1>Tasks</h1>
            <p className="subtitle">Assign work to developers with the right skills.</p>
          </div>
          <Link to="/create" className="button button-primary">
            <Icon name="plus" /> New task
          </Link>
        </div>

        <div className="stats">
          {stats.map((stat) => (
            <button
              key={stat.label}
              type="button"
              className={`stat stat-${stat.tone}`}
              aria-pressed={stat.active}
              title={`Show ${stat.label.toLowerCase()}`}
              onClick={() => setFilters(stat.apply())}
            >
              <div className="stat-label">{stat.label}</div>
              <div className="stat-value">{stat.value}</div>
              {/* Share of all tasks, as a thin bar under the number. */}
              <div className="stat-bar" aria-hidden="true">
                <span style={{ width: `${counts.all ? (stat.value / counts.all) * 100 : 0}%` }} />
              </div>
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div role="alert" className="alert">
          <Icon name="alert" size={18} />
          <span>{error}</span>
          <button type="button" className="alert-close" aria-label="Dismiss" onClick={() => setError("")}>
            <Icon name="close" size={14} />
          </button>
        </div>
      )}

      {loading ? (
        <div className="table skeleton" aria-busy="true">
          <span className="visually-hidden">Loading tasks…</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton-row" aria-hidden="true" />
          ))}
        </div>
      ) : tasks.length === 0 ? (
        <div className="empty">
          <span className="empty-mark" aria-hidden="true">
            <Icon name="plus" />
          </span>
          <p>No tasks yet.</p>
          <Link to="/create" className="button button-primary">
            Create your first task
          </Link>
        </div>
      ) : (
        <>
          <div className="toolbar">
            <div className="view-switch" role="group" aria-label="View">
              <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
                <Icon name="list" size={15} /> List
              </button>
              <button type="button" aria-pressed={view === "board"} onClick={() => setView("board")}>
                <Icon name="board" size={15} /> Board
              </button>
            </div>
            <FilterBar
              filters={filters}
              onChange={setFilters}
              skills={skills}
              developers={developers}
              shown={visible.matched.size}
              total={counts.all}
            />
          </div>
          {(view === "board" ? cards.length : visible.tasks.length) === 0 ? (
            <div className="empty">
              <p>No tasks match these filters.</p>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setFilters(NO_FILTERS)}
              >
                Clear filters
              </button>
            </div>
          ) : view === "board" ? (
            <TaskBoard cards={cards} onMove={move} />
          ) : (
            <div className="table" role="table" aria-label="Tasks">
              <div className="task-row table-head" role="row">
                <div role="columnheader">Task</div>
                <div role="columnheader">Skills</div>
                <div role="columnheader">Status</div>
                <div role="columnheader">Assignee</div>
              </div>
              {visible.tasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  depth={0}
                  developers={developers}
                  skills={skills}
                  onUpdate={update}
                  onAddSubtask={addSubtask}
                  matched={filtering ? visible.matched : undefined}
                  fullTasks={fullTasks}
                />
              ))}
            </div>
          )}
        </>
      )}
      <p className="footnote">
        {view === "board"
          ? "Drag a card to another column, or use the menu on the card. Subtasks appear as their own cards."
          : "The assignee menu only lists developers who have every required skill."}
      </p>
    </>
  );
}
