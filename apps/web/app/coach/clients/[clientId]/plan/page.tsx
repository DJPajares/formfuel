import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ClientPlanPage } from "@/components/client-pages";
import { LoadingState } from "@/components/states";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ClientHub");
  return { title: t("pagePlan") };
}

async function Content({ params }: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await params;
  return <ClientPlanPage clientId={clientId} />;
}

export default function Page({ params }: { params: Promise<{ clientId: string }> }) {
  return (
    <Suspense fallback={<LoadingState rows={3} />}>
      <Content params={params} />
    </Suspense>
  );
}
