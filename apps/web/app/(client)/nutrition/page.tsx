import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell";
import { ClientNutrition } from "@/components/client-nutrition";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Nutrition");
  return { title: t("title") };
}

export default async function Page() {
  const t = await getTranslations("Nutrition");
  return (
    <>
      <PageHeader title={t("title")} />
      <ClientNutrition />
    </>
  );
}
