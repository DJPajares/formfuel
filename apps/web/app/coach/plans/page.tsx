import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PlansLibrary } from "@/components/plans/plans-library";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("CoachPlans");
  return { title: t("title") };
}

export default function Page() {
  return <PlansLibrary />;
}
