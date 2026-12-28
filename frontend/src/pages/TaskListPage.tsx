import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import TaskRow from "../components/TaskRow";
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

  if (loading) return <p>Loading…</p>;

  return (
    <section className="card">
      <h1>Tasks</h1>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {tasks.length === 0 ? (
        <p>
          No tasks yet. <Link to="/create">Create one</Link>.
        </p>
      ) : (
        <table className="task-table">
          <thead>
            <tr>
              <th>Task Title</th>
              <th>Skills</th>
              <th>Status</th>
              <th>Assignee</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => (
              <TaskRow key={task.id} task={task} depth={0} developers={developers} onUpdate={update} />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
