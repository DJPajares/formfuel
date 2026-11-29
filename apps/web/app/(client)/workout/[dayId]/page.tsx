import { Dumbbell } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/app-shell";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/states";
import { buttonVariants } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Workout");
  return { title: t("title") };
}

// Where Start leads. Placeholder until live workout mode (#18) uses the day id.
async function WorkoutContent({ params }: { params: Promise<{ dayId: string }> }) {
  await params;
  const t = await getTranslations("Workout");
  return (
    <>
      <PageHeader title={t("title")} />
      <EmptyState
        icon={Dumbbell}
        title={t("comingTitle")}
        description={t("comingBody")}
        action={
          <Link
            href="/today"
            className={buttonVariants({ variant: "outline", className: "h-11 w-full md:w-auto" })}
          >
            {t("back")}
          </Link>
        }
      />
    </>
  );
}

export default function Page({ params }: { params: Promise<{ dayId: string }> }) {
  return (
    <Suspense fallback={<LoadingState rows={1} />}>
      <WorkoutContent params={params} />
    </Suspense>
  );
}
