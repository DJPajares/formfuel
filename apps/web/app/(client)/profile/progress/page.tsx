import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ClientProgressView } from "@/components/client-progress";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Progress");
  return { title: t("pageTitle") };
}

/** Client Profile › Progress & history. */
export default function Page() {
  return <ClientProgressView />;
}
