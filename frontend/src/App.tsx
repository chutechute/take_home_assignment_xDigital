import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes } from "react-router";
import Icon from "./components/Icon";
import CreateTaskPage from "./pages/CreateTaskPage";
import TaskListPage from "./pages/TaskListPage";
import { applyTheme, initialTheme } from "./theme";

export default function App() {
  const [theme, setTheme] = useState(initialTheme);
  useEffect(() => applyTheme(theme), [theme]);
  const next = theme === "dark" ? "light" : "dark";

  return (
    <>
      <header className="topbar">
        <span className="brand">
          <span className="brand-mark">
            <Icon name="check" />
          </span>
          Taskboard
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
