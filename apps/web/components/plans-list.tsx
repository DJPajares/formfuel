"use client";

import { ClipboardList, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorNotice } from "@/components/error-notice";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { PlanSummary } from "@/lib/plan-types";

/** Lists the signed-in coach's plans with Create and Delete actions. */
export function PlansList() {
  const t = useTranslations("CoachPlans");
  const router = useRouter();
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (state !== "loading") return;
    let active = true;
    void api.plans
      .$get()
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) return setState("failed");
        const data = (await res.json()) as { plans: PlanSummary[] };
        if (!active) return;
        setPlans(data.plans);
        setState("ready");
      })
      .catch(() => {
        if (active) setState("failed");
      });
    return () => {
      active = false;
    };
  }, [state]);

  function retryLoad() {
    setState("loading");
  }

  async function createPlan() {
    setCreating(true);
    setActionError(null);
    try {
      const res = await api.plans.$post({ json: { title: t("untitledPlan") } });
      if (!res.ok) {
        setActionError(t("createFailed"));
        setCreating(false);
        return;
      }
      const created = (await res.json()) as { id: string };
      router.push(`/coach/plans/${created.id}`);
    } catch {
      setActionError(t("createFailed"));
      setCreating(false);
    }
  }

  async function deletePlan(id: string) {
    setDeletingId(id);
    setActionError(null);
    try {
      const res = await api.plans[":id"].$delete({ param: { id } });
      if (!res.ok) {
        setActionError(t("deleteFailed"));
        setDeletingId(null);
        return;
      }
      setPlans((prev) => prev.filter((p) => p.id !== id));
      setConfirmDeleteId(null);
      setDeletingId(null);
    } catch {
      setActionError(t("deleteFailed"));
      setDeletingId(null);
    }
  }

  if (state === "loading") return <LoadingState rows={3} />;
  if (state === "failed") {
    return (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={retryLoad}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {actionError && <ErrorNotice>{actionError}</ErrorNotice>}

      {plans.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={t("emptyTitle")}
          description={t("emptyBody")}
          action={
            <Button
              type="button"
              size="lg"
              className="mt-2 h-11 gap-1.5"
              focusableWhenDisabled
              disabled={creating}
              onClick={() => void createPlan()}
            >
              <Plus className="size-4" aria-hidden="true" />
              {creating ? t("creating") : t("startBlank")}
            </Button>
          }
        />
      ) : (
        <>
          <div className="flex justify-end">
            <Button
              type="button"
              className="h-11 w-full gap-1.5 md:w-auto"
              focusableWhenDisabled
              disabled={creating}
              onClick={() => void createPlan()}
            >
              <Plus className="size-4" aria-hidden="true" />
              {creating ? t("creating") : t("newPlan")}
            </Button>
          </div>

          <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {plans.map((plan) => {
              const confirming = confirmDeleteId === plan.id;
              const deleting = deletingId === plan.id;
              return (
                <li
                  key={plan.id}
                  className="bg-card flex flex-col justify-between gap-3 rounded-xl border p-4"
                >
                  <Link
                    href={`/coach/plans/${plan.id}`}
                    className="focus-visible:ring-ring flex flex-col gap-1.5 rounded-md outline-none focus-visible:ring-3"
                  >
                    <h2 className="text-base font-semibold">{plan.title}</h2>
                    {plan.description && (
                      <p className="text-muted-foreground line-clamp-2 text-sm">
                        {plan.description}
                      </p>
                    )}
                    <p className="text-muted-foreground text-sm">
                      {plan.weeklyTarget
                        ? t("planMetaWithTarget", {
                            days: plan.dayCount,
                            target: plan.weeklyTarget,
                          })
                        : t("planMeta", { days: plan.dayCount })}
                    </p>
                  </Link>

                  <div className="flex items-center justify-end gap-2 border-t pt-2.5">
                    {confirming ? (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-11 lg:h-9"
                          disabled={deleting}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          {t("cancelDelete")}
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          className="h-11 lg:h-9"
                          focusableWhenDisabled
                          disabled={deleting}
                          onClick={() => void deletePlan(plan.id)}
                        >
                          {deleting ? t("deleting") : t("confirmDelete")}
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-11 lg:size-9"
                        aria-label={t("deletePlan", { title: plan.title })}
                        onClick={() => setConfirmDeleteId(plan.id)}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
