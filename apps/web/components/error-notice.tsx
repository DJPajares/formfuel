import type { ReactNode } from "react";

/** A visible error box: a tinted border and background, backed by text. */
export function ErrorNotice({ id, children }: { id?: string | undefined; children: ReactNode }) {
  return (
    <p
      id={id}
      className="border-destructive/50 bg-destructive/10 text-foreground rounded-lg border p-3 text-sm"
      role="alert"
    >
      {children}
    </p>
  );
}
