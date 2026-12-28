import type { Skill } from "../types";
import Icon from "./Icon";

interface Props {
  skills: Skill[];
  selected: number[];
  onChange: (skillIds: number[]) => void;
}

/** Skill toggle chips. Each chip is a real (visually hidden) checkbox, so it works with a keyboard. */
export default function SkillPicker({ skills, selected, onChange }: Props) {
  function toggle(skillId: number) {
    onChange(selected.includes(skillId) ? selected.filter((id) => id !== skillId) : [...selected, skillId]);
  }

  return (
    <>
      {skills.map((skill) => {
        const checked = selected.includes(skill.id);
        return (
          <label key={skill.id} className={`chip ${checked ? "chip-on" : ""}`}>
            <input
              type="checkbox"
              className="visually-hidden"
              checked={checked}
              onChange={() => toggle(skill.id)}
            />
            <Icon name={checked ? "check" : "plus"} size={12} />
            {skill.name}
          </label>
        );
      })}
    </>
  );
}
