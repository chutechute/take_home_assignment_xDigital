import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { api } from "../api";
import Icon from "../components/Icon";
import FilterBar from "../components/FilterBar";
import TaskBoard from "../components/TaskBoard";
import TaskRow from "../components/TaskRow";
import { filterTree, flattenTasks, isFiltering, matches, NO_FILTERS, type Filters } from "../filters";
import { countByStatus, countWithoutSkills, missingSkillsNotice, withStatus } from "../taskRules";
import type { Developer, Skill, Status, Task, TaskChanges } from "../types";

export default function TaskListPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [developers, setDevelopers] = useState<Developer[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  // A notice handed over by the create page (for example skills the AI couldn't identify).
  const notice = (useLocation().state as { notice?: string } | null)?.notice;
  const [error, setError] = useState(notice ?? "");
  const [loadFailed, setLoadFailed] = useState(false);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [view, setView] = useState<"list" | "board">("list");
  const navigate = useNavigate();

  // Show the create page's notice once: clear it from the history entry, so a reload or the
  // Back button doesn't show it again.
  useEffect(() => {
    if (notice) navigate(".", { replace: true, state: null });
  }, [notice, navigate]);

  // Load tasks and developers once, when the page opens.
  useEffect(() => {
    Promise.all([api.getTasks(), api.getDevelopers(), api.getSkills()])
      .then(([tasks, developers, skills]) => {
        setTasks(tasks);
        setDevelopers(developers);
        setSkills(skills);
      })
      .catch((err: Error) => {
        setError(err.message);
        setLoadFailed(true);
      })
      .finally(() => setLoading(false));
  }, []);

  /**
   * Sends a change to the backend, then reloads the list so it matches the database. The list
   * is reloaded after a refusal too, since a refusal often means the page is out of date (for
   * example a task deleted in another tab).
   * Returns the backend's message if the change was refused, or null if it was saved. If the
   * change was saved but the reload fails, it still returns null, so the form doesn't offer
   * to save the same thing twice.
   */
  async function save(send: () => Promise<unknown>): Promise<string | null> {
    setError("");
    let refused: string | null = null;
    try {
      await send();
    } catch (err) {
      refused = (err as Error).message;
    }
    try {
      setTasks(await api.getTasks());
    } catch {
      if (!refused) {
        setError("Your change was saved, but the list could not be refreshed. Please reload the page.");
      }
    }
    return refused;
  }

  /** Status and assignee changes: a refusal is shown in the page's message box. */
  async function update(taskId: number, changes: TaskChanges): Promise<boolean> {
    const refused = await save(() => api.updateTask(taskId, changes));
    if (refused) setError(refused);
    return !refused;
  }

  /**
   * Saves an edit from the editor. A refusal is shown inside the editor, next to what the user
   * typed. If the edit asked the AI for skills (cleared skills or new subtasks) and some tasks
   * still have none, the AI couldn't identify them. The editor closes, so the page says so
   * instead of leaving the user to notice later.
   */
  async function editTask(taskId: number, changes: TaskChanges): Promise<string | null> {
    let saved: Task | undefined;
    const refused = await save(async () => {
      saved = await api.updateTask(taskId, changes);
    });
    const askedAi = changes.skillIds?.length === 0 || changes.subtasks !== undefined;
    const missing = saved && askedAi ? countWithoutSkills(saved) : 0;
    if (!refused && missing > 0) setError(missingSkillsNotice(missing));
    return refused;
  }

  /** Deletes a task and its subtasks; resolves to the refusal message, or null. */
  const deleteTask = (taskId: number) => save(() => api.deleteTask(taskId));

  /**
   * Moves a board card straight away, then saves. If the backend refuses (for example a parent
   * whose subtasks aren't Done), only this card snaps back, so other moves made meanwhile stay.
   */
  async function move(taskId: number, status: Status) {
    const previous = flattenTasks(tasks).find(({ task }) => task.id === taskId)?.task.status;
    setTasks((current) => withStatus(current, taskId, status));
    if (!(await update(taskId, { status })) && previous) {
      setTasks((current) => withStatus(current, taskId, previous));
    }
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
        <div role="alert" className="alert toast">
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
      ) : loadFailed ? (
        <div className="empty">
          <p>The tasks could not be loaded.</p>
          <button type="button" className="button button-secondary" onClick={() => window.location.reload()}>
            Try again
          </button>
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
          {(view === "board" ? cards.length : visible.tasks.length) === 0 && (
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
          )}
          {view === "board" && cards.length > 0 && <TaskBoard cards={cards} onMove={move} />}
          {/* The list stays mounted (only hidden) on the board, so an open editor keeps what was typed. */}
          {visible.tasks.length > 0 && (
            <div className="table" role="table" aria-label="Tasks" hidden={view !== "list"}>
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
                  onEdit={editTask}
                  onDelete={deleteTask}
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
