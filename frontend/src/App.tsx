import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes } from "react-router";
import Icon from "./components/Icon";
import CreateTaskPage from "./pages/CreateTaskPage";
import TaskListPage from "./pages/TaskListPage";
import { applyTheme, initialTheme } from "./theme";

/** The app's own logo: a puzzle piece with a tick, for a task that fits a developer's skills. */
function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      <defs>
        <linearGradient id="brand-tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ba92d0" />
          <stop offset="1" stopColor="#00ccff" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#brand-tile)" />
      <g transform="translate(-1.5 0)">
        <path d="M7 10h5.5a3.5 3.5 0 0 1 7 0H25v5.5a3.5 3.5 0 0 1 0 7V26H7z" fill="#ffffff" />
        <path
          d="M11.5 18.5l3 3 5.5-6"
          fill="none"
          stroke="#5c068c"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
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
            Task<strong>board</strong>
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
