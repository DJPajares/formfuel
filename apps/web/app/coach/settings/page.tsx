import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AccountSection } from "@/components/account-section";
import { PageHeader } from "@/components/app-shell";
import { ProfileCard } from "@/components/profile-card";
import { ProfileLayout } from "@/components/profile-layout";
import { SoloSection } from "@/components/solo-section";
import { ThemeSection } from "@/components/theme-section";
import { UnitsSection } from "@/components/units-section";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("CoachSettings");
  return { title: t("title") };
}

export default async function Page() {
  const t = await getTranslations("CoachSettings");
  return (
    <>
      <PageHeader title={t("title")} />
      <ProfileLayout card={<ProfileCard view="coach" />}>
        <SoloSection />
        <UnitsSection />
        <ThemeSection />
        <AccountSection />
      </ProfileLayout>
    </>
  );
}
