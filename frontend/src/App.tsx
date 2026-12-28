import { NavLink, Route, Routes } from "react-router";
import CreateTaskPage from "./pages/CreateTaskPage";
import TaskListPage from "./pages/TaskListPage";

export default function App() {
  return (
    <>
      <nav className="nav">
        <span className="brand">Task Assignment</span>
        <NavLink to="/" end>
          Tasks
        </NavLink>
        <NavLink to="/create">Create Task</NavLink>
      </nav>
      <main>
        <Routes>
          <Route path="/" element={<TaskListPage />} />
          <Route path="/create" element={<CreateTaskPage />} />
        </Routes>
      </main>
    </>
  );
}
