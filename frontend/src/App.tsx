import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes } from "react-router";
import Icon from "./components/Icon";
import CreateTaskPage from "./pages/CreateTaskPage";
import TaskListPage from "./pages/TaskListPage";
import { applyTheme, initialTheme } from "./theme";

/** The app's own logo: two overlapping circles, a task's skills and a developer's, where they match. */
function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#ffffff" fillOpacity="0.12" />
      <circle cx="12.5" cy="16" r="7.5" fill="none" stroke="#ba92d0" strokeWidth="2.4" />
      <circle cx="19.5" cy="16" r="7.5" fill="none" stroke="#00ccff" strokeWidth="2.4" />
      <path
        d="M13.6 16.2l1.7 1.7 3.2-3.6"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function App() {
  const [theme, setTheme] = useState(initialTheme);
  useEffect(() => applyTheme(theme), [theme]);
  const next = theme === "dark" ? "light" : "dark";

  return (
    <>
      <header className="topbar">
        <span className="brand">
          <BrandMark />
          <span className="brand-name">
            Skill<strong>Match</strong>
          </span>
        </span>
        <nav className="tabs">
          <NavLink to="/" end>
            Tasks
          </NavLink>
          <NavLink to="/create">Create</NavLink>
        </nav>
        <button
          type="button"
          className="theme-toggle"
          aria-label={`Switch to ${next} mode`}
          title={`Switch to ${next} mode`}
          onClick={() => setTheme(next)}
        >
          <Icon name={theme === "dark" ? "sun" : "moon"} size={18} />
        </button>
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<TaskListPage />} />
          <Route path="/create" element={<CreateTaskPage />} />
          <Route
            path="*"
            element={
              <div className="empty">
                <p>This page doesn't exist.</p>
                <Link to="/" className="button button-primary">
                  Go to the task list
                </Link>
              </div>
            }
          />
        </Routes>
      </main>
    </>
  );
}
