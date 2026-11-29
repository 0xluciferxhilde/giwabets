/** theme.ts — dark by default, light on request; the choice survives reloads.
 *  index.html applies a saved "light" choice before first paint (no flash). */
import React from "react";

export type Theme = "dark" | "light";

const KEY = "giwabets-theme";

function savedTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function useTheme() {
  const [theme, setTheme] = React.useState<Theme>(savedTheme);

  React.useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* storage blocked (private mode): theme still applies for this visit */
    }
  }, [theme]);

  const toggle = React.useCallback(() => setTheme((t) => (t === "dark" ? "light" : "dark")), []);
  return { theme, toggle };
}
