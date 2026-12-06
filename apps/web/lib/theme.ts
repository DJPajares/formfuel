"use client";

import { useSyncExternalStore } from "react";
import { LIGHT_QUERY, THEME_KEY } from "@/lib/theme-script";

/** The look chosen on this device: follow the system (the default), or always dark or light. */
export type ThemePref = "auto" | "dark" | "light";
export type Theme = "dark" | "light";

export const THEME_PREFS: ThemePref[] = ["auto", "dark", "light"];

const CHANGE = "formfuel:theme-change";
/** The browser bar colors, matching `--background` in globals.css. */
const BAR = { dark: "#0b1120", light: "#f8fafc" } as const;

/** The choice when storage is blocked (strict private modes), so it holds until a reload. */
let unsaved: ThemePref = "auto";

export function readThemePref(): ThemePref {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "dark" || saved === "light" ? saved : "auto";
  } catch {
    return unsaved;
  }
}

function resolve(pref: ThemePref): Theme {
  if (pref !== "auto") return pref;
  return window.matchMedia(LIGHT_QUERY).matches ? "light" : "dark";
}

/** Puts the theme on <html> and the browser bar (the status bar in the installed app). */
export function applyTheme(pref: ThemePref): void {
  const theme = resolve(pref);
  document.documentElement.dataset.theme = theme;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    // Auto keeps each tag's own media query; a fixed choice paints both the same.
    const media = meta.media.includes("light") ? "light" : "dark";
    meta.content = BAR[pref === "auto" ? media : theme];
  }
}

export function setThemePref(pref: ThemePref): void {
  unsaved = pref;
  try {
    if (pref === "auto") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {
    // Without storage the choice lasts until the page reloads.
  }
  applyTheme(pref);
  window.dispatchEvent(new Event(CHANGE));
}

/**
 * Keeps the theme in step app-wide: Auto follows the system as it changes (for example at
 * sunset), and another tab's choice applies here too. Mounted once, by <ThemeSync />.
 */
export function syncTheme(): () => void {
  const media = window.matchMedia(LIGHT_QUERY);
  const onOutside = () => {
    applyTheme(readThemePref());
    window.dispatchEvent(new Event(CHANGE));
  };
  // The pre-paint script sets data-theme only; this also paints the browser bar.
  applyTheme(readThemePref());
  window.addEventListener("storage", onOutside);
  media.addEventListener("change", onOutside);
  return () => {
    window.removeEventListener("storage", onOutside);
    media.removeEventListener("change", onOutside);
  };
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE, onChange);
  return () => window.removeEventListener(CHANGE, onChange);
}

/** The saved choice and the theme on screen now. On the server both are the dark defaults. */
export function useTheme(): { pref: ThemePref; theme: Theme } {
  const pref = useSyncExternalStore(subscribe, readThemePref, () => "auto" as const);
  const theme = useSyncExternalStore(
    subscribe,
    () => (document.documentElement.dataset.theme === "light" ? "light" : "dark"),
    () => "dark" as const,
  );
  return { pref, theme };
}
