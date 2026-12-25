// Answers from the API kept on the phone, so a screen opens offline (PRD §20.1). Saved per person
// and removed when they sign out.

const PREFIX = "formfuel:saved:";
/** What is saved; each workout day on its own. */
export type SavedName =
  | "me"
  | "overview"
  | "nutrition"
  | "recentFood"
  | "dayType"
  | "progress"
  | "sessions"
  | "clients"
  | "availability"
  | "view"
  | `day:${string}`;

const keyOf = (name: SavedName, clientId: string) => `${PREFIX}${name}:${clientId}`;

/** The saved answer, or undefined when there is none. An answer itself can be null. */
export function readSaved<T>(name: SavedName, clientId: string): T | undefined {
  const saved = localStorage.getItem(keyOf(name, clientId));
  return saved === null ? undefined : (JSON.parse(saved) as T);
}

export function writeSaved(name: SavedName, clientId: string, answer: unknown): void {
  localStorage.setItem(keyOf(name, clientId), JSON.stringify(answer));
}

/** The names of everything saved for a person. */
export function savedNames(clientId: string): SavedName[] {
  const end = `:${clientId}`;
  return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "").flatMap(
    (key) =>
      key.startsWith(PREFIX) && key.endsWith(end)
        ? [key.slice(PREFIX.length, -end.length) as SavedName]
        : [],
  );
}

export function removeSaved(name: SavedName, clientId: string): void {
  localStorage.removeItem(keyOf(name, clientId));
}

export function clearSaved(clientId: string): void {
  for (const name of savedNames(clientId)) removeSaved(name, clientId);
}
