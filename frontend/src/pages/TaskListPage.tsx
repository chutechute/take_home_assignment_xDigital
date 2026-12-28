import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import Icon from "../components/Icon";
import TaskRow from "../components/TaskRow";
import { countByStatus } from "../taskRules";
import type { Developer, Status, Task } from "../types";

export default function TaskListPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [developers, setDevelopers] = useState<Developer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Load tasks and developers once, when the page opens.
  useEffect(() => {
    Promise.all([api.getTasks(), api.getDevelopers()])
      .then(([tasks, developers]) => {
        setTasks(tasks);
        setDevelopers(developers);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  /** Sends a change to the backend, then reloads the list so it matches the database. */
  async function update(taskId: number, changes: { status?: Status; developerId?: number | null }) {
    setError("");
    try {
      await api.updateTask(taskId, changes);
      setTasks(await api.getTasks());
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const counts = countByStatus(tasks);
  const stats = [
    { label: "All tasks", value: counts.all },
    { label: "To-do", value: counts["To-do"] },
    { label: "In progress", value: counts["In Progress"] },
    { label: "Done", value: counts.Done },
  ];

  return (
    <>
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
          <div key={stat.label} className="stat">
            <div className="stat-label">{stat.label}</div>
            <div className="stat-value">{stat.value}</div>
          </div>
        ))}
      </div>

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
        <p className="muted">Loading tasks…</p>
      ) : tasks.length === 0 ? (
        <div className="empty">
          <p>No tasks yet.</p>
          <Link to="/create" className="button button-primary">
            Create your first task
          </Link>
        </div>
      ) : (
        <div className="table" role="table" aria-label="Tasks">
          <div className="task-row table-head" role="row">
            <div role="columnheader">Task</div>
            <div role="columnheader">Skills</div>
            <div role="columnheader">Status</div>
            <div role="columnheader">Assignee</div>
          </div>
          {tasks.map((task) => (
            <TaskRow key={task.id} task={task} depth={0} developers={developers} onUpdate={update} />
          ))}
        </div>
      )}
      <p className="footnote">The assignee menu only lists developers who have every required skill.</p>
    </>
  );
}
