import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell";
import { CoachClients } from "@/components/coach-clients";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Clients");
  return { title: t("title") };
}

export default async function ClientsPage() {
  const t = await getTranslations("Clients");
  return (
    <>
      <PageHeader title={t("title")} />
      <CoachClients />
    </>
  );
}
