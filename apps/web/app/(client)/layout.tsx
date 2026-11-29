import { AppShell } from "@/components/app-shell";

export default function ClientLayout({ children }: LayoutProps<"/">) {
  return <AppShell view="client">{children}</AppShell>;
}
