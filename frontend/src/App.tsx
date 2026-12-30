import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes } from "react-router";
import Icon from "./components/Icon";
import CreateTaskPage from "./pages/CreateTaskPage";
import TaskListPage from "./pages/TaskListPage";
import { applyTheme, initialTheme } from "./theme";

/** The app's own logo: two stacked task cards, the front one ticked. */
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
      <rect x="10" y="6.5" width="15" height="13" rx="3" fill="#ffffff" fillOpacity="0.55" />
      <rect x="7" y="11" width="16" height="14.5" rx="3" fill="#ffffff" />
      <path
        d="M11 18.3l2.6 2.6 5-5.4"
        fill="none"
        stroke="#5c068c"
        strokeWidth="2.5"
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
