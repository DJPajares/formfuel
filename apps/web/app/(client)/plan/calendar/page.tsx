import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ClientCalendar } from "@/components/client-calendar";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Schedule");
  return { title: t("clientTitle") };
}

export default function Page() {
  return <ClientCalendar />;
}
