import type { Filters } from "../filters";
import { isFiltering, NO_FILTERS } from "../filters";
import type { Developer, Skill, Status } from "../types";
import { STATUSES } from "../types";
import Icon from "./Icon";

interface Props {
  filters: Filters;
  onChange: (filters: Filters) => void;
  skills: Skill[];
  developers: Developer[];
  shown: number;
  total: number;
}

/** Search box and filter menus. Filtering happens in the browser; the API is unchanged. */
export default function FilterBar({ filters, onChange, skills, developers, shown, total }: Props) {
  const set = (changes: Partial<Filters>) => onChange({ ...filters, ...changes });

  return (
    <div className="filter-bar" role="search">
      <label className="search">
        <Icon name="search" size={16} />
        <input
          type="search"
          aria-label="Search tasks"
          placeholder="Search tasks"
          value={filters.query}
          onChange={(e) => set({ query: e.target.value })}
        />
      </label>
      <select
        className="filter-select"
        aria-label="Filter by status"
        value={filters.status}
        onChange={(e) => set({ status: e.target.value as Status | "" })}
      >
        <option value="">Any status</option>
        {STATUSES.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <select
        className="filter-select"
        aria-label="Filter by skill"
        value={filters.skillId ?? ""}
        onChange={(e) => set({ skillId: e.target.value ? Number(e.target.value) : null })}
      >
        <option value="">Any skill</option>
        {skills.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <select
        className="filter-select"
        aria-label="Filter by assignee"
        value={filters.assignee}
        onChange={(e) => {
          const v = e.target.value;
          set({ assignee: v === "" || v === "unassigned" ? v : Number(v) });
        }}
      >
        <option value="">Anyone</option>
        <option value="unassigned">Unassigned</option>
        {developers.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      {isFiltering(filters) && (
        <>
          <span className="filter-count" aria-live="polite">
            {shown} of {total} match
          </span>
          <button type="button" className="button button-ghost" onClick={() => onChange(NO_FILTERS)}>
            Clear filters
          </button>
        </>
      )}
    </div>
  );
}
