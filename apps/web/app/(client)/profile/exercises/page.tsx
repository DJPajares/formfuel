import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ExerciseAvailabilityList } from "@/components/exercise-availability-list";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AvailableAt");
  return { title: t("pageTitle") };
}

/** Where the client can do each exercise ("Available at"), editable any time. */
export default function Page() {
  return <ExerciseAvailabilityList />;
}
