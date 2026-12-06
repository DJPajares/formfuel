"use client";

import { useEffect } from "react";
import { syncTheme } from "@/lib/theme";

/** Keeps the theme and browser bar in step on every page, signed in or not (lib/theme.ts). */
export function ThemeSync() {
  useEffect(() => syncTheme(), []);
  return null;
}
