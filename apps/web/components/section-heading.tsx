import type { ReactNode } from "react";

/** A quiet label above a group of cards on Profile and Settings pages. */
export function SectionHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2
      id={id}
      className="text-muted-foreground mx-1 text-sm font-semibold tracking-wider uppercase"
    >
      {children}
    </h2>
  );
}
