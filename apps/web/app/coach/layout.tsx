import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";

export default function CoachLayout({ children }: LayoutProps<"/coach">) {
  return (
    <Suspense>
      <AppShell view="coach">{children}</AppShell>
    </Suspense>
  );
}
