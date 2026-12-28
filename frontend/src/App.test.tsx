// Component tests: fetch is replaced by a fake, so no backend is needed.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import type { Developer, Skill, Task } from "./types";

const skills: Skill[] = [
  { id: 1, name: "Frontend" },
  { id: 2, name: "Backend" },
];
const developers: Developer[] = [
  { id: 1, name: "Alice", skills: [skills[0]] },
  { id: 2, name: "Bob", skills: [skills[1]] },
  { id: 3, name: "Carol", skills },
];
const tasks: Task[] = [
  {
    id: 1,
    title: "Profile page",
    status: "To-do",
    skillsByAi: false,
    parentId: null,
    developer: null,
    skills,
    subtasks: [
      {
        id: 2,
        title: "Upload API",
        status: "To-do",
        skillsByAi: false,
        parentId: 1,
        developer: null,
        skills: [skills[1]],
        subtasks: [],
      },
    ],
  },
];

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string, options?: RequestInit) => {
    if (options?.method === "PATCH")
      return json({ error: "Alice does not have the required skill(s): Backend" }, 422);
    if (options?.method === "POST") return json(tasks[0], 201);
    if (url === "/api/tasks") return json(tasks);
    if (url === "/api/developers") return json(developers);
    if (url === "/api/skills") return json(skills);
    return json({ error: "Not found" }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
});

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("Task list page", () => {
  it("lists tasks and their subtasks", async () => {
    renderAt("/");
    expect(await screen.findByText("Profile page")).toBeInTheDocument();
    expect(screen.getByText("Upload API")).toBeInTheDocument();
    expect(screen.getByText("Frontend, Backend")).toBeInTheDocument();
  });

  it("only offers developers with all the required skills", async () => {
    renderAt("/");
    const select = await screen.findByLabelText("Assignee of Profile page");
    const names = within(select)
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(names).toEqual(["Unassigned", "Carol"]);
  });

  it("does not allow Done while a subtask is not Done", async () => {
    renderAt("/");
    const select = await screen.findByLabelText("Status of Profile page");
    expect(within(select).getByRole("option", { name: "Done" })).toBeDisabled();
  });

  it("shows the API's error message when an update is rejected", async () => {
    renderAt("/");
    await userEvent.selectOptions(await screen.findByLabelText("Status of Upload API"), "Done");
    expect(await screen.findByRole("alert")).toHaveTextContent("Alice does not have the required skill(s)");
  });
});

describe("Create task page", () => {
  it("creates a task with nested subtasks", async () => {
    const user = userEvent.setup();
    renderAt("/create");

    await user.type(screen.getByLabelText("Title of task 1"), "Profile feature");
    await user.click(await screen.findByRole("checkbox", { name: "Frontend" }));
    await user.click(screen.getByRole("button", { name: "Add Subtask" }));
    await user.type(screen.getByLabelText("Title of task 1.1"), "Profile page");
    // The second "Add Subtask" button belongs to subtask 1.1.
    await user.click(screen.getAllByRole("button", { name: "Add Subtask" })[1]);
    await user.type(screen.getByLabelText("Title of task 1.1.1"), "Upload API");
    await user.click(screen.getByRole("button", { name: "Save" }));

    const post = fetchMock.mock.calls.find(([, options]) => options?.method === "POST");
    expect(JSON.parse(post![1].body)).toEqual({
      title: "Profile feature",
      skillIds: [1],
      subtasks: [
        {
          title: "Profile page",
          skillIds: [],
          subtasks: [{ title: "Upload API", skillIds: [], subtasks: [] }],
        },
      ],
    });
    // After saving, the app goes back to the task list.
    expect(await screen.findByRole("heading", { name: "Tasks" })).toBeInTheDocument();
  });

  it("does not submit when a title is empty", async () => {
    const user = userEvent.setup();
    renderAt("/create");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Every task and subtask needs a title.");
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
  });
});
