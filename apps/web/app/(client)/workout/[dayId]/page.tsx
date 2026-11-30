import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { LiveWorkout } from "@/components/live/live-workout";
import { LoadingState } from "@/components/states";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Live");
  return { title: t("title") };
}

// Live workout mode for one plan day (PRD §9). Everything runs on the device, so it opens and
// resumes offline.
async function WorkoutContent({ params }: { params: Promise<{ dayId: string }> }) {
  const { dayId } = await params;
  return <LiveWorkout dayId={dayId} />;
}

export default function Page({ params }: { params: Promise<{ dayId: string }> }) {
  return (
    <Suspense fallback={<LoadingState rows={1} />}>
      <WorkoutContent params={params} />
    </Suspense>
  );
}
