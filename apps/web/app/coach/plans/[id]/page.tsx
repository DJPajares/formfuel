import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PlanBuilder } from "@/components/plan-builder/plan-builder";
import { LoadingState } from "@/components/states";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PlanBuilder");
  return { title: t("pageTitle") };
}

async function PlanBuilderContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PlanBuilder planId={id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<LoadingState rows={3} />}>
      <PlanBuilderContent params={params} />
    </Suspense>
  );
}
