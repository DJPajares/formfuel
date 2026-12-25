import { useState } from "react";
import { Uniwind } from "uniwind";

// Dark, light, or whichever the phone uses (PRD §4.1). Kept per phone, also after signing out.

const KEY = "formfuel:theme";
export const THEMES = ["auto", "dark", "light"] as const;
export type Theme = (typeof THEMES)[number];

function savedTheme(): Theme {
  const saved = localStorage.getItem(KEY);
  return THEMES.find((theme) => theme === saved) ?? "auto";
}

/** Shows the chosen theme. Call it before the first screen, so the app doesn't open in the other. */
export function applyTheme(): void {
  const theme = savedTheme();
  Uniwind.setTheme(theme === "auto" ? "system" : theme);
}

export function useTheme(): [Theme, (theme: Theme) => void] {
  const [theme, setTheme] = useState(savedTheme);
  return [
    theme,
    (next) => {
      localStorage.setItem(KEY, next);
      setTheme(next);
      applyTheme();
    },
  ];
}
