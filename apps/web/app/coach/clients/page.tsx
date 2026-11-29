import { Users } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell";
import { ListDetail } from "@/components/list-detail";
import { EmptyState } from "@/components/empty-state";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Clients");
  return { title: t("title") };
}

// Placeholder until invites (#13) and client detail (#21) ship; the list-detail layout is real.
export default async function ClientsPage() {
  const t = await getTranslations("Clients");
  return (
    <>
      <PageHeader title={t("title")} />
      <ListDetail
        list={<EmptyState icon={Users} title={t("emptyTitle")} description={t("emptyBody")} />}
        emptyDetail={
          <p className="text-muted-foreground bg-surface rounded-lg border p-6 text-base md:text-sm">
            {t("selectClient")}
          </p>
        }
      />
    </>
  );
}
