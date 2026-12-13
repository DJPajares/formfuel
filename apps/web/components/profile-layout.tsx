import type { ReactNode } from "react";

/** Both Profile pages: the profile card, then the rest. One column on phone; side by side from
 * tablet up (PRD §4.3). */
export function ProfileLayout({ card, children }: { card: ReactNode; children: ReactNode }) {
  return (
    <div className="grid items-start gap-5 md:grid-cols-2 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-6">
      <div className="md:sticky md:top-[calc(var(--shell-top)+var(--page-fade))]">{card}</div>
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
    </div>
  );
}
