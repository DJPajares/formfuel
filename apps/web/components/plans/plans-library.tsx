"use client";

import { type ScheduleMode, toLocalDateString } from "@formfuel/shared";
import { Plus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "cn";
import { isSolo, useMe } from "@/components/me-provider";
import { AssignSheet, type AssignCandidate } from "@/components/plans/assign-sheet";
import { NewPlanOptions } from "@/components/plans/new-plan-options";
import { PlanAvatar } from "@/components/plans/plan-avatar";
import { PlanCard } from "@/components/plans/plan-card";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import type { PlanSummary } from "@/lib/plan-types";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";

/** How long a deleted plan can be brought back before it is deleted for real. */
const UNDO_DELETE_MS = 10_000;

const FILTERS = ["all", "live", "idle", "templates"] as const;
type Filter = (typeof FILTERS)[number];

interface Client {
  id: string;
  displayName: string;
}

type Load =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "ready"; plans: PlanSummary[]; clients: Client[] };

async function fetchLibrary(): Promise<Load> {
  try {
    const [plansRes, clientsRes] = await Promise.all([api.plans.$get(), api.clients.$get()]);
    if (!plansRes.ok || !clientsRes.ok) return { kind: "failed" };
    const [{ plans }, { clients }] = await Promise.all([plansRes.json(), clientsRes.json()]);
    return { kind: "ready", plans, clients };
  } catch {
    return { kind: "failed" };
  }
}

/**
 * The coach's plan library (PRD §6, §8): plans and templates as cards with their rotation and
 * who trains on them, filters and search, assigning from a card, and starting a new plan.
 */
export function PlansLibrary() {
  const t = useTranslations("CoachPlans");
  const format = useFormatter();
  const router = useRouter();
  const { state: meState } = useMe();
  const me = meState.kind === "ready" ? meState.me : null;
  const solo = me ? isSolo(me) : false;

  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [now] = useState(() => new Date());
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<PlanSummary | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [creating, setCreating] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  /** Plans hidden while their Undo toast shows; each is deleted when its timer runs out. */
  const pendingDeletes = useRef(
    new Map<string, { timer: ReturnType<typeof setTimeout>; toastId: string | number }>(),
  );

  useEffect(() => {
    if (load.kind !== "loading") return;
    let active = true;
    void fetchLibrary().then((next) => {
      if (active) setLoad(next);
    });
    return () => {
      active = false;
    };
  }, [load.kind]);

  // Silently refresh plans when returning via Back button / bfcache / tab focus.
  useRevalidateOnReturn(() => {
    void refresh();
  }, load.kind === "ready");

  // Leaving the page doesn't cancel a delete: send the ones still waiting on Undo now.
  useEffect(() => {
    const pending = pendingDeletes.current;
    return () => {
      for (const [id, { timer, toastId }] of pending) {
        clearTimeout(timer);
        // Undo can't work once the page is gone, so the toast must not offer it.
        toast.dismiss(toastId);
        void api.plans[":id"].$delete({ param: { id } }).catch(() => undefined);
      }
      pending.clear();
    };
  }, []);

  /** Loads the library again without the loading state, after a change the server shapes. */
  async function refresh() {
    const next = await fetchLibrary();
    if (next.kind !== "ready") return;
    // Plans waiting on Undo stay hidden until their delete is sent.
    const pending = pendingDeletes.current;
    setLoad({ ...next, plans: next.plans.filter((p) => !pending.has(p.id)) });
  }

  const plans = load.kind === "ready" ? load.plans : [];
  const clients = load.kind === "ready" ? load.clients : [];

  const nameOf = (a: { id: string; displayName: string; isSelf: boolean }) =>
    a.isSelf ? t("you") : a.displayName || t("unnamed");

  /** Each person's current plan of this coach's, by person id. */
  const planOfPerson = new Map<string, PlanSummary>();
  for (const plan of plans) for (const a of plan.assignees) planOfPerson.set(a.id, plan);

  const regular = plans.filter((p) => !p.isTemplate);
  const templates = plans.filter((p) => p.isTemplate);
  const counts: Record<Filter, number> = {
    all: regular.length,
    live: regular.filter((p) => p.assignees.length > 0).length,
    idle: regular.filter((p) => p.assignees.length === 0).length,
    templates: templates.length,
  };
  const clientsWithoutPlan = clients.filter((c) => !planOfPerson.has(c.id));
  const clientsTraining = clients.length - clientsWithoutPlan.length;

  const needle = query.trim().toLocaleLowerCase();
  const shown = (filter === "templates" ? templates : regular)
    .filter((p) =>
      filter === "live"
        ? p.assignees.length > 0
        : filter === "idle"
          ? p.assignees.length === 0
          : true,
    )
    .filter((p) => !needle || p.title.toLocaleLowerCase().includes(needle));

  const pickForClient = clients.find((c) => c.id === pickFor) ?? null;
  const pickForName = pickForClient ? pickForClient.displayName || t("unnamed") : null;

  // In solo mode the coach can assign a plan to themselves (PRD §19).
  const self = solo && me ? me : null;
  const candidates: AssignCandidate[] = [
    ...(self
      ? [{ id: self.id, name: t("youSolo"), avatarName: self.displayName, isSelf: true }]
      : []),
    ...clients.map((c) => {
      const name = c.displayName || t("unnamed");
      return { id: c.id, name, avatarName: c.displayName, isSelf: false };
    }),
  ].map((c) => {
    const current = planOfPerson.get(c.id);
    return { ...c, current: current ? { id: current.id, title: current.title } : null };
  });

  async function createBlank() {
    setCreating("blank");
    try {
      const res = await api.plans.$post({ json: { title: t("untitledPlan") } });
      if (!res.ok) throw new Error("create");
      const created = (await res.json()) as { id: string };
      router.push(`/coach/plans/${created.id}`);
    } catch {
      toast.error(t("createFailed"));
      setCreating(null);
    }
  }

  /** Creates an independent plan from a template and opens it (PRD §6.1). */
  async function createFromTemplate(id: string) {
    setCreating(id);
    setBusyId(id);
    try {
      const res = await api.plans[":id"].copy.$post({ param: { id }, json: { asTemplate: false } });
      if (!res.ok) throw new Error("copy");
      const created = (await res.json()) as { id: string };
      router.push(`/coach/plans/${created.id}`);
    } catch {
      toast.error(t("createFailed"));
      setCreating(null);
      setBusyId(null);
    }
  }

  async function saveAsTemplate(plan: PlanSummary) {
    setBusyId(plan.id);
    try {
      const res = await api.plans[":id"].copy.$post({
        param: { id: plan.id },
        json: { asTemplate: true },
      });
      if (!res.ok) throw new Error("copy");
      await refresh();
      toast(t("toastTemplateSaved", { title: plan.title }));
    } catch {
      toast.error(t("templateFailed"));
    } finally {
      setBusyId(null);
    }
  }

  function setPlans(update: (prev: PlanSummary[]) => PlanSummary[]) {
    setLoad((prev) => (prev.kind === "ready" ? { ...prev, plans: update(prev.plans) } : prev));
  }

  /** Hides the plan at once and deletes it when the Undo toast runs out (like the builder). */
  function deletePlan(plan: PlanSummary) {
    const index = plans.indexOf(plan);
    setPlans((prev) => prev.filter((p) => p.id !== plan.id));
    const restore = () =>
      setPlans((prev) => {
        if (prev.some((p) => p.id === plan.id)) return prev;
        const next = [...prev];
        next.splice(Math.min(index, next.length), 0, plan);
        return next;
      });
    const timer = setTimeout(() => {
      pendingDeletes.current.delete(plan.id);
      void api.plans[":id"]
        .$delete({ param: { id: plan.id } })
        .then((res) => {
          if (!res.ok && res.status !== 404) throw new Error("delete");
        })
        .catch(() => {
          restore();
          toast.error(t("deleteFailed", { title: plan.title }));
        });
    }, UNDO_DELETE_MS);
    const message =
      plan.assignees.length > 0
        ? t("toastDeletedAssigned", { title: plan.title, count: plan.assignees.length })
        : t("toastDeleted", { title: plan.title });
    const toastId = toast(message, {
      duration: UNDO_DELETE_MS,
      action: {
        label: t("undo"),
        onClick: () => {
          clearTimeout(timer);
          pendingDeletes.current.delete(plan.id);
          restore();
        },
      },
    });
    pendingDeletes.current.set(plan.id, { timer, toastId });
  }

  async function assign(plan: PlanSummary, ids: string[], scheduleMode: ScheduleMode) {
    const localDate = toLocalDateString();
    const results = await Promise.all(
      ids.map(async (clientId) => {
        try {
          const res = await api.clients[":clientId"].assignment.$put({
            param: { clientId },
            json: { planId: plan.id, localDate, scheduleMode },
          });
          return res.ok;
        } catch {
          return false;
        }
      }),
    );
    const names = new Map(candidates.map((c) => [c.id, c.name]));
    const nameFor = (id: string) => names.get(id) ?? t("unnamed");
    const done = ids.filter((_, i) => results[i]);
    const failed = ids.filter((_, i) => !results[i]);
    await refresh();
    if (done.length > 0) {
      toast(
        t(scheduleMode === "calendar" ? "toastAssignedCalendar" : "toastAssigned", {
          title: plan.title,
          names: format.list(done.map(nameFor), { type: "conjunction" }),
        }),
      );
    }
    if (failed.length > 0) {
      toast.error(
        t("assignFailed", {
          title: plan.title,
          names: format.list(failed.map(nameFor), { type: "conjunction" }),
        }),
      );
      return;
    }
    setAssigning(null);
    setPickFor(null);
  }

  const heading = (
    <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">{t("title")}</h1>
  );
  if (load.kind !== "ready") {
    return (
      <div className="flex flex-col gap-5 md:gap-6">
        {heading}
        {load.kind === "loading" ? (
          <LoadingState rows={3} />
        ) : (
          <ErrorState
            title={t("loadFailedTitle")}
            description={t("loadFailedBody")}
            onRetry={() => setLoad({ kind: "loading" })}
          />
        )}
      </div>
    );
  }

  const hasPlans = plans.length > 0;
  // With templates but no plans yet, the first-plan card stands in for the plan grid.
  const showFirstPlan = regular.length === 0 && filter !== "templates";
  const firstPlanCard = (
    <section
      aria-labelledby="first-plan-heading"
      className="bg-card relative flex flex-col gap-5 overflow-hidden rounded-3xl border p-5 md:p-7"
    >
      <div
        aria-hidden="true"
        className="bg-primary/20 pointer-events-none absolute -top-28 -right-20 size-72 rounded-full blur-3xl"
      />
      <div className="relative flex flex-col gap-2">
        <span className="bg-primary/10 text-primary self-start rounded-full px-2.5 py-1 text-xs font-semibold">
          {t("emptyEyebrow")}
        </span>
        <h2 id="first-plan-heading" className="text-2xl font-extrabold tracking-tight">
          {t("emptyTitle")}
        </h2>
        <p className="text-muted-foreground max-w-prose text-base">{t("emptyBody")}</p>
      </div>
      <NewPlanOptions
        className="relative lg:grid-cols-3"
        templates={templates}
        creating={creating}
        onBlank={() => void createBlank()}
        onTemplate={(id) => void createFromTemplate(id)}
      />
    </section>
  );
  const nudgeClient = pickForClient ?? clientsWithoutPlan[0] ?? null;

  return (
    <div className="flex flex-col gap-5 md:gap-6">
      <div className="flex flex-wrap items-end gap-3 md:gap-4">
        <div className="min-w-48 flex-1">
          {heading}
          <p className="text-muted-foreground mt-1.5 text-base">
            {t("summary", {
              clients: clientsTraining,
              plans: regular.length,
              templates: templates.length,
            })}
          </p>
        </div>
        {hasPlans && (
          <>
            <InputGroup className="order-last h-11 w-full rounded-xl md:order-none md:w-72">
              <InputGroupAddon>
                <Search aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                aria-label={t("searchLabel")}
                placeholder={t("searchPlaceholder")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="text-base"
              />
            </InputGroup>
            <Button
              type="button"
              className="h-11 gap-2 rounded-xl px-4 text-base font-semibold shadow-lg md:text-sm"
              onClick={() => setNewOpen(true)}
            >
              <Plus className="size-5" aria-hidden="true" />
              {t("newPlan")}
            </Button>
          </>
        )}
      </div>

      {hasPlans ? (
        <>
          {nudgeClient && regular.length > 0 && filter !== "templates" && (
            <div className="bg-warning/10 flex flex-wrap items-center gap-3 rounded-2xl border p-3.5 md:flex-nowrap">
              <PlanAvatar
                id={nudgeClient.id}
                name={nudgeClient.displayName}
                isSelf={false}
                className="size-10 border-0 text-sm"
              />
              <div className="min-w-40 flex-1">
                <p className="text-base font-semibold">
                  {pickForName
                    ? t("nudgePickingTitle", { name: pickForName })
                    : clientsWithoutPlan.length === 1
                      ? t("nudgeOne", { name: nudgeClient.displayName || t("unnamed") })
                      : t("nudgeMany", { count: clientsWithoutPlan.length })}
                </p>
                <p className="text-muted-foreground text-sm">
                  {pickForName ? t("nudgePickingBody", { name: pickForName }) : t("nudgeBody")}
                </p>
              </div>
              {pickFor ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 rounded-xl lg:h-9"
                  onClick={() => setPickFor(null)}
                >
                  {t("nudgeCancel")}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  className="bg-warning/15 text-warning hover:bg-warning/20 h-11 rounded-xl font-semibold lg:h-9"
                  onClick={() => {
                    setPickFor(nudgeClient.id);
                    if (filter === "live") setFilter("all");
                  }}
                >
                  {t("nudgePick")}
                </Button>
              )}
            </div>
          )}

          <ScrollShadow orientation="horizontal" size={32} className="-mx-1 max-w-full px-1 pb-1">
            <ToggleGroup
              aria-label={t("filterLabel")}
              value={[filter]}
              onValueChange={(value) => {
                const next = value[0] as Filter | undefined;
                if (next) setFilter(next);
              }}
              className="w-max flex-nowrap"
            >
              {FILTERS.map((id) => (
                <ToggleGroupItem
                  key={id}
                  value={id}
                  variant="outline"
                  className="text-muted-foreground aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:border-foreground h-10 shrink-0 gap-2 rounded-full px-4 font-semibold"
                >
                  {t(`filter_${id}`)}
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-px font-mono text-xs",
                      filter === id
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-raised text-foreground",
                    )}
                  >
                    {format.number(counts[id])}
                  </span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </ScrollShadow>

          {showFirstPlan ? (
            firstPlanCard
          ) : shown.length > 0 ? (
            <ul className="grid gap-3.5 md:gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {shown.map((plan) => (
                <PlanCard
                  key={plan.id}
                  plan={plan}
                  now={now}
                  nameOf={nameOf}
                  pickForName={pickForName}
                  busy={busyId === plan.id}
                  onAssign={() => setAssigning(plan)}
                  onUseTemplate={() => void createFromTemplate(plan.id)}
                  onSaveTemplate={() => void saveAsTemplate(plan)}
                  onDelete={() => deletePlan(plan)}
                />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground py-10 text-center text-base">
              {needle
                ? t("noMatches", { query: query.trim() })
                : filter === "idle"
                  ? t("noneIdle")
                  : filter === "live"
                    ? t("noneLive")
                    : t("noneTemplates")}
            </p>
          )}
        </>
      ) : (
        firstPlanCard
      )}

      <AssignSheet
        plan={assigning}
        candidates={candidates}
        initialPicked={pickFor ? [pickFor] : []}
        onClose={() => setAssigning(null)}
        onAssign={(ids, mode) => (assigning ? assign(assigning, ids, mode) : Promise.resolve())}
      />

      <Sheet open={newOpen} onOpenChange={setNewOpen}>
        <SheetContent
          side="bottom"
          scrollable
          className="max-h-[90dvh] gap-0 rounded-t-3xl pb-[max(1.25rem,env(safe-area-inset-bottom))] md:max-w-3xl md:rounded-2xl md:pb-6"
          closeLabel={t("close")}
        >
          <SheetHeader className="gap-1.5 px-5 pt-6 pr-14 pb-4">
            <SheetTitle className="text-2xl font-extrabold tracking-tight">
              {t("newTitle")}
            </SheetTitle>
            <SheetDescription className="text-sm leading-relaxed">{t("newBody")}</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-3 px-5">
            <NewPlanOptions
              templates={templates}
              creating={creating}
              onBlank={() => void createBlank()}
              onTemplate={(id) => void createFromTemplate(id)}
            />
            {templates.length === 0 && (
              <p className="text-muted-foreground text-sm">{t("newNoTemplates")}</p>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
