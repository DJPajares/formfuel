import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ClientTodayDashboard } from "@/components/client-today-dashboard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Today");
  return { title: t("title") };
}

export default function Page() {
  return <ClientTodayDashboard />;
}
