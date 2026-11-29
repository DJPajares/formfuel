import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";

// Suspense lets dynamic client routes (/workout/[dayId]) read the pathname, as in the coach layout.
export default function ClientLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense>
      <AppShell view="client">{children}</AppShell>
    </Suspense>
  );
}
