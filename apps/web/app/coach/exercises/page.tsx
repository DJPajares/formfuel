import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ExerciseLibrary } from "@/components/exercises/exercise-library";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Exercises");
  return { title: t("title") };
}

export default function Page() {
  return <ExerciseLibrary />;
}
