import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app-shell";
import { ExerciseLibrary } from "@/components/exercises/exercise-library";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Exercises");
  return { title: t("title") };
}

export default async function Page() {
  const t = await getTranslations("Exercises");
  return (
    <>
      <PageHeader title={t("title")} />
      <ExerciseLibrary />
    </>
  );
}
