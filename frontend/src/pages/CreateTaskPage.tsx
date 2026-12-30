import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../api";
import { hasEmptyTitle, newDraft, toNewTask, type DraftTask } from "../components/draftTask";
import Icon, { Sparkle } from "../components/Icon";
import TaskFormNode from "../components/TaskFormNode";
import type { Skill, Task } from "../types";

/** Every draft in the tree, the root included. */
function flatten(draft: DraftTask): DraftTask[] {
  return [draft, ...draft.subtasks.flatMap(flatten)];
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

  const all = flatten(draft);
  const aiCount = all.filter((d) => d.skillIds.length === 0).length;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault(); // stop the browser from reloading the page
    if (hasEmptyTitle(draft)) {
      setError("Please enter a title for every task and subtask.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const created = await api.createTask(toNewTask(draft));
      // Tasks left without skills are ones the AI couldn't identify (for example it was
      // unavailable). Say so on the list, instead of leaving it to be found later.
      const missing = countWithoutSkills(created);
      navigate("/", {
        state: missing
          ? {
              notice: `The skills of ${missing === 1 ? "1 task" : `${missing} tasks`} could not be identified automatically. Use the edit button to pick them before assigning.`,
            }
          : undefined,
      });
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form className="create-layout" onSubmit={handleSubmit}>
      <div className="create-main">
        <h1>Create task</h1>
        <p className="subtitle">
          Break big work into subtasks. If no skills are selected, AI will choose them based on the task
          title.
        </p>
        {error && (
          <div role="alert" className="alert">
            <Icon name="alert" size={18} />
            <span>{error}</span>
          </div>
        )}
        <TaskFormNode draft={draft} label="1" skills={skills} onChange={setDraft} />
      </div>

      <aside className="summary">
        <h2>Summary</h2>
        <dl>
          <div>
            <dt>Tasks</dt>
            <dd>1</dd>
          </div>
          <div>
            <dt>Subtasks</dt>
            <dd>{all.length - 1}</dd>
          </div>
          <div>
            <dt>Skills by AI</dt>
            <dd className="ai-count">{aiCount}</dd>
          </div>
        </dl>
        {aiCount > 0 && (
          <p className="disclaimer">
            <Sparkle size={12} /> AI can make mistakes. Check the skills it picks on the task list, and edit
            them if needed.
          </p>
        )}
        <p className="footnote">
          New tasks start as To-do and unassigned. Assign developers from the task list.
        </p>
        <button type="submit" className="button button-primary button-block" disabled={saving}>
          {saving ? "Saving…" : `Save ${all.length} ${all.length === 1 ? "task" : "tasks"}`}
        </button>
        <Link to="/" className="button button-ghost button-block">
          Cancel
        </Link>
      </aside>
    </form>
  );
}

function countWithoutSkills(task: Task): number {
  return (
    (task.skills.length === 0 ? 1 : 0) + task.subtasks.reduce((n, sub) => n + countWithoutSkills(sub), 0)
  );
}
