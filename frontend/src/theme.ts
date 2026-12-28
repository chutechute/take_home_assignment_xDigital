// Light or dark theme. The choice is saved in the browser, so it's remembered between visits;
// before anything is saved, the system setting is used.
export type Theme = "light" | "dark";
const KEY = "taskboard-theme";

export function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Storage can be blocked (for example in private browsing); fall back to the system setting.
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Not saved, but the theme still applies for this visit.
  }
}
