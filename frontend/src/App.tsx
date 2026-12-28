import { NavLink, Route, Routes } from "react-router";
import Icon from "./components/Icon";
import CreateTaskPage from "./pages/CreateTaskPage";
import TaskListPage from "./pages/TaskListPage";

export default function App() {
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
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<TaskListPage />} />
          <Route path="/create" element={<CreateTaskPage />} />
        </Routes>
      </main>
    </>
  );
}
