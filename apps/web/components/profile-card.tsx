"use client";

import { Pencil, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { DisplayNameForm } from "@/components/display-name-form";
import { isSolo, type Me, useMe, type View } from "@/components/me-provider";
import { type MeStats, useMeStats } from "@/components/profile-stats";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Up to two initials from the name, by whole characters so accents and emoji stay intact. */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toLocaleUpperCase();
}

/** Moves focus to what replaced the control the user just pressed. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

const RING_RADIUS = 55;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * The top of Profile (client view) and Settings (coach view): who you are, edited in place, and
 * a few numbers that make the page feel like yours rather than a form.
 */
export function ProfileCard({ view }: { view: View }) {
  const t = useTranslations("ProfileCard");
  const tName = useTranslations("DisplayName");
  const { state } = useMe();
  const stats = useMeStats();
  const [editing, setEditing] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);

  if (state.kind !== "ready") return null;
  const { me } = state;
  const named = me.displayName.trim() !== "";
  const week = view === "client" ? stats?.client?.week : undefined;
  const progress = week?.target ? Math.min(1, week.completed / week.target) : 0;
  const initials = initialsOf(me.displayName);
  const done = () => {
    setEditing(false);
    setReturnFocus(true);
  };

  return (
    <section
      aria-labelledby="profile-name"
      className="bg-card relative isolate flex flex-col overflow-hidden rounded-2xl border"
    >
      {/* A soft brand glow behind the avatar; decoration only. */}
      <div
        aria-hidden="true"
        className="from-primary/20 absolute -top-24 -right-20 -z-10 size-72 rounded-full bg-radial to-transparent to-70%"
      />
      <div className="flex flex-col items-center gap-4 px-5 pt-6 text-center">
        <div className="relative size-30 shrink-0">
          {view === "client" ? (
            <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
              <circle
                cx="60"
                cy="60"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="6"
                className="stroke-surface-raised"
              />
              <circle
                cx="60"
                cy="60"
                r={RING_RADIUS}
                fill="none"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={`${progress * RING_LENGTH} ${RING_LENGTH}`}
                className={cn(
                  "stroke-primary motion-safe:transition-[stroke-dasharray] motion-safe:duration-700",
                  progress === 0 && "opacity-0",
                )}
              />
            </svg>
          ) : (
            <div
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-[conic-gradient(var(--primary),var(--set-working),var(--primary))] p-1"
            >
              <div className="bg-card size-full rounded-full" />
            </div>
          )}
          <div
            aria-hidden="true"
            className={cn(
              "absolute inset-3 flex items-center justify-center rounded-full text-4xl font-bold tracking-tight",
              named
                ? "from-muscle-secondary to-primary text-primary-foreground bg-linear-to-br"
                : "border-muted-foreground text-muted-foreground border-2 border-dashed",
            )}
          >
            {named ? initials : <UserRound className="size-10" />}
          </div>
        </div>

        {!named || editing ? (
          <div className="flex w-full max-w-sm flex-col gap-3">
            {!named && (
              <h2 id="profile-name" className="text-2xl font-bold tracking-tight text-balance">
                {t("noNameTitle")}
              </h2>
            )}
            {named && (
              <h2 id="profile-name" className="sr-only">
                {me.displayName}
              </h2>
            )}
            <DisplayNameForm
              initial={me.displayName}
              showHint={!named}
              onSaved={done}
              {...(named && { onCancel: done })}
            />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1">
            <div className="flex max-w-full min-w-0 items-center gap-1 pl-11">
              <h2
                id="profile-name"
                className="min-w-0 text-3xl leading-tight font-bold tracking-tight wrap-anywhere"
              >
                {me.displayName}
              </h2>
              <Button
                ref={returnFocus ? focusOnMount : undefined}
                variant="ghost"
                size="icon"
                className="text-muted-foreground size-11 shrink-0"
                aria-label={t("editName")}
                onClick={() => setEditing(true)}
              >
                <Pencil className="size-5" aria-hidden="true" />
              </Button>
            </div>
            <p className="text-muted-foreground text-base md:text-sm">{tName("hint")}</p>
          </div>
        )}

        <RoleChips me={me} />
      </div>

      <Numbers view={view} stats={stats} />
    </section>
  );
}

function RoleChips({ me }: { me: Me }) {
  const t = useTranslations("Account");
  const roles = [
    me.isCoach && t("roleCoach"),
    me.hasActiveCoach && t("roleClient"),
    isSolo(me) && t("roleSolo"),
  ].filter((role): role is string => Boolean(role));
  if (roles.length === 0) return null;
  return (
    <ul className="flex flex-wrap justify-center gap-2">
      {roles.map((role) => (
        <li
          key={role}
          className="bg-surface-raised flex h-8 items-center rounded-full px-3 text-sm font-medium"
        >
          {role}
        </li>
      ))}
    </ul>
  );
}

/** Three numbers under the card. Hidden offline, since they come from the server. */
function Numbers({ view, stats }: { view: View; stats: MeStats | null | undefined }) {
  const t = useTranslations("ProfileCard");
  // Offline, or the server no longer agrees this view applies: show no numbers.
  if (stats === null || (stats && stats[view] === null)) return <div className="h-6" />;

  let tiles: {
    key: string;
    value: ReactNode;
    label: string;
    sr?: string | undefined;
    tone?: string | undefined;
  }[];
  if (view === "client") {
    const client = stats?.client;
    const week = client?.week;
    tiles = [
      {
        key: "workouts",
        value: client?.workouts,
        label: t("workouts", { count: client?.workouts ?? 0 }),
      },
      { key: "month", value: client?.thisMonth, label: t("thisMonth") },
      {
        key: "week",
        value:
          week &&
          (week.target
            ? t("weekValue", { completed: week.completed, target: week.target })
            : week.completed),
        label: t("thisWeek"),
        ...(week?.target && {
          sr: t("weekSr", { completed: week.completed, target: week.target }),
        }),
        tone: week?.target && week.completed >= week.target ? "text-success" : undefined,
      },
    ];
  } else {
    const coach = stats?.coach;
    tiles = [
      {
        key: "clients",
        value: coach?.activeClients,
        label: t("activeClients", { count: coach?.activeClients ?? 0 }),
      },
      { key: "plans", value: coach?.plans, label: t("plans", { count: coach?.plans ?? 0 }) },
      {
        key: "workouts",
        value: coach?.clientWorkoutsThisWeek,
        label: t("clientWorkouts"),
        tone: coach?.clientWorkoutsThisWeek ? "text-success" : undefined,
      },
    ];
  }

  return (
    <dl
      aria-label={t("stats")}
      aria-busy={stats === undefined}
      className="divide-border mt-6 grid grid-cols-3 divide-x border-t"
    >
      {tiles.map((tile) => (
        <div
          key={tile.key}
          className="flex flex-col-reverse items-center justify-end gap-0.5 px-2 py-4"
        >
          <dt className="text-muted-foreground text-center text-sm leading-tight">{tile.label}</dt>
          <dd className={cn("text-2xl font-bold tabular-nums", tile.tone)}>
            {tile.value === undefined ? (
              <span className="bg-surface-raised inline-block h-7 w-8 animate-pulse rounded-md motion-reduce:animate-none" />
            ) : tile.sr ? (
              <>
                <span aria-hidden="true">{tile.value}</span>
                <span className="sr-only">{tile.sr}</span>
              </>
            ) : (
              tile.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
