import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ClientPlanView } from "@/components/client-plan-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PlanPage");
  return { title: t("title") };
}

export default function Page() {
  return <ClientPlanView />;
}
