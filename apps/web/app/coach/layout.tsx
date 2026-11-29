import { AppShell } from "@/components/app-shell";

export default function CoachLayout({ children }: LayoutProps<"/coach">) {
  return <AppShell view="coach">{children}</AppShell>;
}
