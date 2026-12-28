import { workload } from "../taskRules";
import type { Developer, Task } from "../types";
import Avatar from "./Avatar";
import SkillTags from "./SkillTags";

interface Props {
  developers: Developer[];
  tasks: Task[];
  selected: number | null; // the developer the tasks are filtered by, if any
  onSelect: (developerId: number | null) => void;
}

/** Each developer's skills and current workload. Clicking one shows only their tasks. */
export default function TeamPanel({ developers, tasks, selected, onSelect }: Props) {
  const load = workload(tasks);
  const busiest = Math.max(1, ...[...load.values()].map((l) => l.open));

  return (
    <section className="team" aria-label="Team">
      {developers.map((dev) => {
        const { open, done } = load.get(dev.id) ?? { open: 0, done: 0 };
        return (
          <button
            key={dev.id}
            type="button"
            className="member"
            aria-pressed={selected === dev.id}
            aria-label={`Show ${dev.name}'s tasks`}
            onClick={() => onSelect(selected === dev.id ? null : dev.id)}
          >
            <span className="member-head">
              <Avatar id={dev.id} name={dev.name} />
              <span className="member-name">{dev.name}</span>
              <span className="member-load">
                {open} open · {done} done
              </span>
            </span>
            <SkillTags skills={dev.skills} byAi={false} />
            <span className="workload" aria-hidden="true">
              <span style={{ width: `${(open / busiest) * 100}%` }} />
            </span>
          </button>
        );
      })}
    </section>
  );
}
