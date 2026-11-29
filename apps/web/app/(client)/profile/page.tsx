import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AccountSection } from "@/components/account-section";
import { PageHeader } from "@/components/app-shell";
import { CoachSection } from "@/components/coach-section";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Profile");
  return { title: t("title") };
}

export default async function Page() {
  const t = await getTranslations("Profile");
  return (
    <>
      <PageHeader title={t("title")} />
      <AccountSection />
      <CoachSection />
    </>
  );
}
