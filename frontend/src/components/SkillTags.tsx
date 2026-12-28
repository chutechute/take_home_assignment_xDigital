import type { Skill } from "../types";
import { Sparkle } from "./Icon";

/** Coloured skill tags, plus an "AI" badge when the skills were identified by the LLM. */
export default function SkillTags({ skills, byAi }: { skills: Skill[]; byAi: boolean }) {
  if (skills.length === 0) return <span className="muted">None</span>;
  return (
    <div className="tags">
      {skills.map((skill) => (
        <span key={skill.id} className={`tag tag-${skill.name.toLowerCase()}`}>
          {skill.name}
        </span>
      ))}
      {byAi && (
        <span className="tag tag-ai" title="Skills identified by AI">
          <Sparkle /> AI
        </span>
      )}
    </div>
  );
}
