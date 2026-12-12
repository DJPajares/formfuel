import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell";
import { ClientProgressLink } from "@/components/client-progress";
import { CoachSection } from "@/components/coach-section";
import { ExerciseAvailabilityLink } from "@/components/exercise-availability-list";
import { ProfileCard } from "@/components/profile-card";
import { ProfileLayout } from "@/components/profile-layout";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Profile");
  return { title: t("title") };
}

/** Who the client is and who coaches them. Settings open from the avatar menu. */
export default async function Page() {
  const t = await getTranslations("Profile");
  return (
    <>
      <PageHeader title={t("title")} />
      <ProfileLayout card={<ProfileCard />}>
        <ClientProgressLink />
        <CoachSection />
        <ExerciseAvailabilityLink />
      </ProfileLayout>
    </>
  );
}
