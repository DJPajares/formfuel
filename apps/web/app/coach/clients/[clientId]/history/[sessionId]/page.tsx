import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { LoadingState } from "@/components/states";
import { CoachWorkoutRecord } from "@/components/workout-record";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ClientSessions");
  return { title: t("workoutPage") };
}

async function Content({ params }: { params: Promise<{ clientId: string; sessionId: string }> }) {
  const { clientId, sessionId } = await params;
  return <CoachWorkoutRecord clientId={clientId} sessionId={sessionId} />;
}

export default function Page({
  params,
}: {
  params: Promise<{ clientId: string; sessionId: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState rows={3} />}>
      <Content params={params} />
    </Suspense>
  );
}
