// Answers from the API kept on the phone, so a screen opens offline (PRD §20.1). Saved per person
// and removed when they sign out.

const PREFIX = "formfuel:saved:";
const NAMES = ["me", "overview"] as const;
export type SavedName = (typeof NAMES)[number];

const keyOf = (name: SavedName, clientId: string) => `${PREFIX}${name}:${clientId}`;

/** The saved answer, or undefined when there is none. An answer itself can be null. */
export function readSaved<T>(name: SavedName, clientId: string): T | undefined {
  const saved = localStorage.getItem(keyOf(name, clientId));
  return saved === null ? undefined : (JSON.parse(saved) as T);
}

export function writeSaved(name: SavedName, clientId: string, answer: unknown): void {
  localStorage.setItem(keyOf(name, clientId), JSON.stringify(answer));
}

export function clearSaved(clientId: string): void {
  for (const name of NAMES) localStorage.removeItem(keyOf(name, clientId));
}
