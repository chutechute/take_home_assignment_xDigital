import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { api } from "../api";
import { newDraft, type DraftTask } from "../components/draftTask";
import TaskFormNode from "../components/TaskFormNode";
import type { NewTask, Skill } from "../types";

/** Drops the React-only `key`, giving the shape the API expects. */
function toNewTask({ title, skillIds, subtasks }: DraftTask): NewTask {
  return { title: title.trim(), skillIds, subtasks: subtasks.map(toNewTask) };
}

function hasEmptyTitle(draft: DraftTask): boolean {
  return draft.title.trim() === "" || draft.subtasks.some(hasEmptyTitle);
}

export default function CreateTaskPage() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [draft, setDraft] = useState<DraftTask>(newDraft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    api
      .getSkills()
      .then(setSkills)
      .catch((err: Error) => setError(err.message));
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault(); // stop the browser from reloading the page
    if (hasEmptyTitle(draft)) {
      setError("Every task and subtask needs a title.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api.createTask(toNewTask(draft));
      navigate("/");
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <section className="card">
      <h1>Create Task(s)</h1>
      <form onSubmit={handleSubmit}>
        <TaskFormNode draft={draft} label="1" skills={skills} onChange={setDraft} />
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="actions">
          <button type="submit" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </section>
  );
}
