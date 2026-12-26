"use client";

import { Copy, Plus, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { FLOATING_ACTION, FloatingAction } from "@/components/floating-action";
import { PageHeader } from "@/components/app-shell";
import { toast } from "sonner";
import { isSolo, useMe } from "@/components/me-provider";
import { AssignSheet, type AssignCandidate, calendarHref } from "@/components/plans/assign-sheet";
import { PlanAvatar } from "@/components/plans/plan-avatar";
import { PlanCard } from "@/components/plans/plan-card";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import { type PlanSummary } from "@/lib/plan-types";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";

/** How long a deleted plan can be brought back before it is deleted for real. */
const UNDO_DELETE_MS = 10_000;

const FILTERS = ["all", "live", "idle"] as const;
type Filter = (typeof FILTERS)[number];

interface Client {
  id: string;
  displayName: string;
  /** Trains on one of this coach's plans now, even one no library plan is the source of. */
  hasPlan: boolean;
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

/** True when a key press is typed into a field, so a page shortcut must leave it alone. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/**
 * The coach's plan library (PRD §6, §8): every plan is reusable, since adding one to a calendar
 * copies it. Cards show each plan's workouts and who uses it, with filters, search, adding to a
 * calendar from a card, duplicating, and starting a new plan.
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
  // Which of the two "New plan" buttons has its menu open.
  const [newOpen, setNewOpen] = useState<"page" | "floating" | null>(null);
  const [newButton, setNewButton] = useState<HTMLButtonElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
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

  // "/" jumps to search on a keyboard, as in most web apps.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target) || !searchRef.current) return;
      // Not while a sheet or popover is open over the page.
      if (
        event.target instanceof Element &&
        event.target.closest('[role="dialog"], [data-slot="popover-content"]')
      )
        return;
      event.preventDefault();
      searchRef.current.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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

  const counts: Record<Filter, number> = {
    all: plans.length,
    live: plans.filter((p) => p.assignees.length > 0).length,
    idle: plans.filter((p) => p.assignees.length === 0).length,
  };
  const clientsWithoutPlan = clients.filter((c) => !c.hasPlan && !planOfPerson.has(c.id));
  const clientsTraining = clients.length - clientsWithoutPlan.length;

  const needle = query.trim().toLocaleLowerCase();
  const shown = plans
    .filter((p) =>
      filter === "live"
        ? p.assignees.length > 0
        : filter === "idle"
          ? p.assignees.length === 0
          : true,
    )
    // Search finds plans by their own title or a workout in them.
    .filter(
      (p) =>
        !needle ||
        p.title.toLocaleLowerCase().includes(needle) ||
        p.days.some((d) => d.title.toLocaleLowerCase().includes(needle)),
    );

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

  /** Makes an independent copy of a plan, titled as a copy, and opens it (PRD §6.1). */
  async function duplicate(plan: PlanSummary) {
    setCreating(plan.id);
    setBusyId(plan.id);
    try {
      const res = await api.plans[":id"].copy.$post({
        param: { id: plan.id },
        json: { asTemplate: false, title: t("copyTitle", { title: plan.title }).slice(0, 120) },
      });
      if (!res.ok) throw new Error("copy");
      const created = (await res.json()) as { id: string };
      router.push(`/coach/plans/${created.id}`);
    } catch {
      toast.error(t("duplicateFailed"));
      setCreating(null);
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

  const heading = <PageHeader title={t("title")} />;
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
  const firstPlanCard = (
    <section
      aria-labelledby="first-plan-heading"
      className="bg-card flex flex-col items-start gap-4 rounded-2xl border p-5 md:p-7"
    >
      <div className="flex flex-col gap-2">
        <h2 id="first-plan-heading" className="text-2xl font-extrabold tracking-tight">
          {t("emptyTitle")}
        </h2>
        <p className="text-muted-foreground max-w-prose text-base">{t("emptyBody")}</p>
      </div>
      <Button
        type="button"
        className="h-11 gap-2 rounded-xl px-4 text-base font-semibold md:text-sm"
        disabled={creating !== null}
        onClick={() => void createBlank()}
      >
        <Plus className="size-5" aria-hidden="true" />
        {creating === "blank" ? t("creating") : t("emptyAction")}
      </Button>
    </section>
  );
  const nudgeClient = pickForClient ?? clientsWithoutPlan[0] ?? null;

  const newPlanMenu = (place: "page" | "floating") => (
    <Popover open={newOpen === place} onOpenChange={(isOpen) => setNewOpen(isOpen ? place : null)}>
      <PopoverTrigger
        render={
          <Button
            ref={place === "page" ? setNewButton : undefined}
            type="button"
            className={
              place === "page"
                ? "h-11 gap-2 rounded-xl px-4 text-base font-semibold md:text-sm"
                : FLOATING_ACTION
            }
          />
        }
      >
        <Plus
          className={place === "page" ? "size-5" : "size-5.5"}
          strokeWidth={place === "page" ? 2 : 2.5}
          aria-hidden="true"
        />
        {t("newPlan")}
      </PopoverTrigger>
      <PopoverContent align="end" className="bg-card w-80 gap-0 rounded-2xl p-1.5 shadow-xl">
        <Button
          type="button"
          variant="ghost"
          className="h-auto justify-start gap-3 rounded-xl p-2.5 text-left font-normal whitespace-normal"
          disabled={creating !== null}
          onClick={() => void createBlank()}
        >
          <span className="bg-primary/12 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
            <Plus className="size-5" aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-base font-semibold md:text-sm">
              {creating === "blank" ? t("creating") : t("blankTitle")}
            </span>
            <span className="text-muted-foreground text-sm md:text-xs">{t("blankBody")}</span>
          </span>
        </Button>
        {plans.length > 0 && (
          <>
            <div className="bg-border mx-1 my-1.5 h-px" />
            <p className="text-muted-foreground px-2.5 pt-1 pb-1.5 text-xs font-semibold tracking-wider uppercase">
              {t("copyHeading")}
            </p>
            <ScrollShadow className="flex max-h-72 flex-col">
              {plans.map((plan) => (
                <Button
                  key={plan.id}
                  type="button"
                  variant="ghost"
                  className="h-auto min-h-11 justify-start gap-3 rounded-xl px-2.5 py-2 text-left font-normal whitespace-normal"
                  disabled={creating !== null}
                  aria-label={t("copyLabel", { title: plan.title })}
                  onClick={() => void duplicate(plan)}
                >
                  <Copy className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-base font-medium md:text-sm">
                      {creating === plan.id ? t("creating") : plan.title}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {t("workoutCount", { count: plan.days.length })}
                    </span>
                  </span>
                </Button>
              ))}
            </ScrollShadow>
          </>
        )}
      </PopoverContent>
    </Popover>
  );

  return (
    <div className="flex flex-col gap-5 md:gap-6">
      <div className="flex flex-wrap items-end gap-3 md:gap-4">
        <div className="w-full">
          <PageHeader
            title={t("title")}
            description={t("summary", { clients: clientsTraining, plans: plans.length })}
            actions={hasPlans && newPlanMenu("page")}
          />
        </div>
        {hasPlans && (
          <>
            <InputGroup className="h-11 w-full rounded-xl md:w-80">
              <InputGroupAddon>
                <Search aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                ref={searchRef}
                type="search"
                aria-label={t("searchLabel")}
                placeholder={t("searchPlaceholder")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setQuery("");
                }}
                className="text-base [&::-webkit-search-cancel-button]:hidden"
              />
              <InputGroupAddon align="inline-end">
                {query ? (
                  <InputGroupButton
                    size="icon-sm"
                    aria-label={t("clearSearch")}
                    onClick={() => {
                      setQuery("");
                      searchRef.current?.focus();
                    }}
                  >
                    <X aria-hidden="true" />
                  </InputGroupButton>
                ) : (
                  <kbd
                    aria-hidden="true"
                    className="text-muted-foreground hidden rounded-md border px-1.5 font-mono text-xs lg:inline"
                  >
                    {t("searchShortcut")}
                  </kbd>
                )}
              </InputGroupAddon>
            </InputGroup>
          </>
        )}
      </div>

      {hasPlans && (
        <FloatingAction anchor={newButton} hold={newOpen === "floating"}>
          {newPlanMenu("floating")}
        </FloatingAction>
      )}

      {hasPlans ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <ScrollShadow orientation="horizontal" size={32} className="-mx-1 max-w-full px-1">
              <ToggleGroup
                aria-label={t("filterLabel")}
                value={[filter]}
                onValueChange={(value) => {
                  const next = value[0] as Filter | undefined;
                  if (next) setFilter(next);
                }}
                spacing={1}
                className="bg-surface-raised/60 w-max flex-nowrap rounded-xl border p-1"
              >
                {FILTERS.map((id) => (
                  <ToggleGroupItem
                    key={id}
                    value={id}
                    className="text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground h-10 shrink-0 gap-2 rounded-lg px-3.5 font-semibold aria-pressed:shadow-sm lg:h-9"
                  >
                    {t(`filter_${id}`)}
                    <span className="text-muted-foreground font-mono text-xs">
                      {format.number(counts[id])}
                    </span>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </ScrollShadow>

            {nudgeClient && (
              <div className="bg-card flex min-w-0 grow basis-full items-center gap-3 rounded-2xl border p-2 pl-2.5 lg:ml-auto lg:max-w-xl lg:flex-none">
                <PlanAvatar
                  id={nudgeClient.id}
                  name={nudgeClient.displayName}
                  isSelf={false}
                  className="size-8 border-0 text-xs"
                />
                <p className="min-w-0 flex-1 text-sm leading-snug">
                  {pickForName
                    ? t("nudgePickingBody", { name: pickForName })
                    : clientsWithoutPlan.length === 1
                      ? t("nudgeOne", { name: nudgeClient.displayName || t("unnamed") })
                      : t("nudgeMany", { count: clientsWithoutPlan.length })}
                </p>
                {pickFor ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 shrink-0 rounded-xl lg:h-9"
                    onClick={() => setPickFor(null)}
                  >
                    {t("nudgeCancel")}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-11 shrink-0 rounded-xl font-semibold lg:h-9"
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
          </div>

          {shown.length > 0 ? (
            <ul className="grid gap-3 md:gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {shown.map((plan) => (
                <PlanCard
                  key={plan.id}
                  plan={plan}
                  now={now}
                  nameOf={nameOf}
                  pickForName={pickForName}
                  busy={busyId === plan.id}
                  onAssign={() =>
                    // Picking a plan for a client without one: straight to their calendar.
                    pickFor ? router.push(calendarHref(pickFor, plan.id)) : setAssigning(plan)
                  }
                  onDuplicate={() => void duplicate(plan)}
                  onDelete={() => deletePlan(plan)}
                />
              ))}
            </ul>
          ) : (
            <div className="text-muted-foreground flex flex-col items-center gap-2 py-10 text-center text-base">
              <p>
                {needle
                  ? t("noMatches", { query: query.trim() })
                  : filter === "idle"
                    ? t("noneIdle")
                    : t("noneLive")}
              </p>
              {needle && (
                <Button type="button" variant="ghost" className="h-11" onClick={() => setQuery("")}>
                  {t("clearSearch")}
                </Button>
              )}
            </div>
          )}
        </>
      ) : (
        firstPlanCard
      )}

      <AssignSheet plan={assigning} candidates={candidates} onClose={() => setAssigning(null)} />
    </div>
  );
}
