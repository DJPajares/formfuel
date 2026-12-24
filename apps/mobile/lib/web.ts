import * as Linking from "expo-linking";

// What this app can't do yet opens in the web app (ADR 0004).

const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL || "http://localhost:3000";

/** Opens a web app page in the browser. Resolves false when the phone can't. */
export async function openWeb(path: string): Promise<boolean> {
  try {
    await Linking.openURL(`${WEB_URL}${path}`);
    return true;
  } catch {
    return false;
  }
}

/** The web app's address as people type it. */
export const WEB_HOST = WEB_URL.replace(/^https?:\/\//, "");
