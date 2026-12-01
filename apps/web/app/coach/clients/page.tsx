import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { CoachClients } from "@/components/coach-clients";
import { LoadingState } from "@/components/states";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Clients");
  return { title: t("title") };
}

// Clients roster pulse and each client's focused workspace (PRD §13).
export default function ClientsPage() {
  return (
    <Suspense fallback={<LoadingState rows={3} />}>
      <CoachClients />
    </Suspense>
  );
}
