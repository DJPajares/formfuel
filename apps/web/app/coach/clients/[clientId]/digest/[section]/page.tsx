import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { LoadingState } from "@/components/states";
import { isDigestSection } from "@/components/weekly-digest-data";
import { WeeklyDigestDetail } from "@/components/weekly-digest-detail";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string }>;
}): Promise<Metadata> {
  const { section } = await params;
  const t = await getTranslations("Digest");
  if (!isDigestSection(section)) return { title: t("heading") };
  const titles = {
    workouts: t("workoutsPageTitle"),
    prs: t("prsPageTitle"),
    care: t("carePageTitle"),
    readiness: t("readinessPageTitle"),
  } as const;
  return { title: titles[section] };
}

async function DigestSectionContent({
  params,
}: {
  params: Promise<{ clientId: string; section: string }>;
}) {
  const { clientId, section } = await params;
  if (!isDigestSection(section)) notFound();
  return <WeeklyDigestDetail clientId={clientId} section={section} />;
}

export default function Page({
  params,
}: {
  params: Promise<{ clientId: string; section: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState rows={3} />}>
      <DigestSectionContent params={params} />
    </Suspense>
  );
}
