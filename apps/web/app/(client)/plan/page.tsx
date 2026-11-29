import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell";
import { PlanDays } from "@/components/client-plan";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PlanPage");
  return { title: t("title") };
}

export default async function Page() {
  const t = await getTranslations("PlanPage");
  return (
    <>
      <PageHeader title={t("title")} />
      <PlanDays />
    </>
  );
}
