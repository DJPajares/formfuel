import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ClientNutrition } from "@/components/client-nutrition";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Nutrition");
  return { title: t("title") };
}

export default function Page() {
  return <ClientNutrition />;
}
