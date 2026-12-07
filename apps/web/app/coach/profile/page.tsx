import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CoachProfilePage } from "@/components/coach-profile-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("CoachProfile");
  return { title: t("title") };
}

export default function Page() {
  return <CoachProfilePage />;
}
