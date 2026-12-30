# Frontend

[← Back to the README](../README.md)

A **single-page application** (React Router): the browser loads the app once, and moving between the Task List and Create pages swaps React components without a page reload. Opening or refreshing `/create` directly also works, because nginx sends `index.html` for every non-API path and React Router shows the right page.

![Board view in dark mode: To-do, In Progress and Done columns](screenshots/board-dark.png)

**Task list (`/`)**

- **Summary cards** count tasks by status and unassigned, subtasks included. Clicking one filters the list: All tasks, To-do, In progress and Done pick the status; Unassigned is an on/off filter that combines with them.
- **Search and filters** (status, skill, assignee or unassigned) work in both views. Filtering happens in the browser. A matching subtask keeps its parent rows visible but faded, so the tree still makes sense.
- **List view** (default): a table with subtasks indented under their parent and collapsible. Tasks with subtasks show a progress bar. Skills are coloured tags, with an **AI** badge when the LLM picked them.
- **Board view**: To-do, In Progress and Done columns, with every task and subtask as a card. Drag a card, or use its menu (works by keyboard). A card moves at once; if the backend refuses, it snaps back and the reason is shown.
- **Status and assignee** are dropdowns that save straight away. The assignee list only shows developers with every required skill, and "Done" is disabled until every subtask is Done.
- **Editing**: the pencil next to a title opens an inline editor for the title and skills (for example to fix a wrong AI pick). Clearing every skill hands the choice back to the AI. The editor can also add subtasks, except under a Done task; the edit and the new subtasks are saved together in one request. The editor stays open with what was typed when switching to the board and back, and **Delete task** asks once more, naming how many subtasks go with it.
- **Needs skills**: a task whose skills the AI couldn't identify gets an orange **Needs skills** tag, and its assignee menu stays disabled until skills are picked. After creating such tasks, the list says so straight away, and so does the editor when a save leaves a task without skills.
- **Long and deep content**: long titles wrap inside their column, and indentation stops after 6 levels (deeper subtasks show their level, such as `L8`).
- **Errors** appear where the user is looking: inside the editor for an edit, and in a message box at the bottom of the window for a status or assignee change. After a refused change the list reloads, so a task changed or deleted elsewhere is shown as it really is.

**Create task (`/create`)**

![Create page: a task with two subtasks and a summary panel](screenshots/create-task.png)

- One card per task, with **Add subtask** on every card, so subtasks nest to any depth (joined by connector lines).
- Skills are toggle chips. When none is picked, the card says the AI will choose them, and the summary notes that AI can make mistakes.
- The summary panel counts tasks, subtasks and how many will use AI; the Save button says how many tasks will be created.

**Dark mode**: the moon/sun button in the top bar. It follows the system setting until changed, remembers the choice, and is applied before the page draws, so there is no white flash.

Key components:

- `TaskRow` renders one task row and then renders itself for each subtask (recursion), with deeper indentation. It keeps its own expanded/collapsed state.
- `TaskFormNode` renders the form for one task and then renders itself for each subtask. The whole draft tree lives in `CreateTaskPage`'s state. A child sends its updated version up through `onChange`, and the parent replaces that child in its `subtasks` list (immutable updates, so React re-renders correctly).
- `TaskEditor` is the inline edit form, and `SkillPicker` the skill chips shared by the create and edit forms.
- `SkillTags`, `Avatar` and `Icon` are small presentational components; `taskRules.ts` holds pure helpers (qualified developers, subtask progress, counts) that are easy to test.
- `api.ts` wraps `fetch` and turns API errors into thrown `Error`s with the server's message.
- Styling is one CSS file with design tokens (CSS variables) at the top; no CSS framework. Fonts (Inter, Space Grotesk) are bundled with `@fontsource`, so the app works offline. The colours follow the HTX palette from htx.gov.sg (purple `#5c068c`, lavender `#ba92d0`, pale lilac `#f9effe`, and logo cyan `#00ccff`), while status, AI and error colours are kept separate so they stay easy to tell apart. Animations are turned off when the system asks for reduced motion.
- Accessibility: real `<select>`, `<button>` and checkbox inputs (skill chips are styled checkboxes), labels on every control, visible focus outlines, and `aria-expanded` on the collapse buttons.
