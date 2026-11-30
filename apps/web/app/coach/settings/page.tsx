import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AccountSection } from "@/components/account-section";
import { PageHeader } from "@/components/app-shell";
import { SoloSection } from "@/components/solo-section";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("CoachSettings");
  return { title: t("title") };
}

export default async function Page() {
  const t = await getTranslations("CoachSettings");
  return (
    <>
      <PageHeader title={t("title")} />
      <AccountSection />
      <SoloSection />
    </>
  );
}
