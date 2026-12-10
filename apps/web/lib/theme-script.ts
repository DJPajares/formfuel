/** Shared by the pre-paint script (server) and lib/theme.ts (browser). */
export const THEME_KEY = "formfuel:theme";
export const LIGHT_QUERY = "(prefers-color-scheme: light)";

/**
 * Runs in <head> before the first paint, so a saved theme never flashes the other one. It mirrors
 * `applyTheme` in lib/theme.ts; keep the two in step.
 */
export const THEME_SCRIPT = `(function(){try{var p=localStorage.getItem("${THEME_KEY}");var t=p==="dark"||p==="light"?p:matchMedia("${LIGHT_QUERY}").matches?"light":"dark";document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="dark";}})();`;
