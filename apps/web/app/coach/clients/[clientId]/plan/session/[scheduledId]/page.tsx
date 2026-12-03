import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { SessionPage } from "@/components/session-page";
import { LoadingState } from "@/components/states";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Session");
  return { title: t("pageTitle") };
}

async function Content({ params }: { params: Promise<{ clientId: string; scheduledId: string }> }) {
  const { clientId, scheduledId } = await params;
  return <SessionPage clientId={clientId} scheduledId={scheduledId} />;
}

export default function Page({
  params,
}: {
  params: Promise<{ clientId: string; scheduledId: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState rows={3} />}>
      <Content params={params} />
    </Suspense>
  );
}
