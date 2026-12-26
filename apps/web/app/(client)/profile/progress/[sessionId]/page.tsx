import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { LoadingState } from "@/components/states";
import { ClientWorkoutRecord } from "@/components/workout-record";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ClientSessions");
  return { title: t("workoutPage") };
}

async function Content({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <ClientWorkoutRecord sessionId={sessionId} />;
}

export default function Page({ params }: { params: Promise<{ sessionId: string }> }) {
  return (
    <Suspense fallback={<LoadingState rows={3} />}>
      <Content params={params} />
    </Suspense>
  );
}
