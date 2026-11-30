import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/app-shell";
import { CoachClients } from "@/components/coach-clients";
import { LoadingState } from "@/components/states";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Clients");
  return { title: t("title") };
}

// Clients with this week's activity, and each client's plan, workouts and targets (PRD §13).
export default async function ClientsPage() {
  const t = await getTranslations("Clients");
  return (
    <>
      <PageHeader title={t("title")} />
      <Suspense fallback={<LoadingState />}>
        <CoachClients />
      </Suspense>
    </>
  );
}
