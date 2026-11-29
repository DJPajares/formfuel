import { ListChecks } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell";
import { EmptyState } from "@/components/empty-state";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PlanPage");
  return { title: t("title") };
}

// Placeholder until the feature ships; the shell and empty state are real.
export default async function Page() {
  const t = await getTranslations("PlanPage");
  return (
    <>
      <PageHeader title={t("title")} />
      <EmptyState icon={ListChecks} title={t("emptyTitle")} description={t("emptyBody")} />
    </>
  );
}
