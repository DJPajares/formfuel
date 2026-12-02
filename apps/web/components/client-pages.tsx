"use client";

import type { LoadUnit } from "@formfuel/shared";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { ClientDashboard } from "@/components/client-dashboard";
import { ClientPlanAssignment } from "@/components/client-plan-assignment";
import { ClientProgram } from "@/components/client-program";
import { ClientSessions } from "@/components/client-sessions";
import {
  BackLink,
  CLIENTS_PATH,
  ClientSubPage,
  useClientIdentity,
} from "@/components/client-workspace";
import { ErrorNotice } from "@/components/error-notice";
import { useMe } from "@/components/me-provider";
import { NutritionTargetForm } from "@/components/nutrition-target-form";
import { PainFlagsReview } from "@/components/pain-flags-review";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { WeeklyDigest } from "@/components/weekly-digest";
import { api } from "@/lib/api";

const focusOnMount = (element: HTMLElement | null) => element?.focus();

/** Null until the profile says which unit, so loads never show in the wrong one first. */
function useUnit(): LoadUnit | null {
  const { state } = useMe();
  return state.kind === "ready" ? state.me.unitPreference : state.kind === "loading" ? null : "kg";
}

function WithUnit({ children }: { children: (unit: LoadUnit) => ReactNode }) {
  const unit = useUnit();
  return unit ? children(unit) : <LoadingState rows={2} />;
}

/** A client's dashboard, the entry point to their sub-pages. */
export function ClientDashboardPage({ clientId }: { clientId: string }) {
  const t = useTranslations("Clients");
  const [load, retry] = useClientIdentity(clientId);
  if (load.kind === "loading") return <LoadingState rows={3} />;
  if (load.kind === "ready") return <ClientDashboard key={clientId} who={load.who} />;
  return (
    <div className="flex flex-col gap-4">
      <BackLink href={CLIENTS_PATH} label={t("back")} />
      {load.kind === "failed" ? (
        <ErrorState title={t("loadFailedTitle")} description={t("loadFailed")} onRetry={retry} />
      ) : (
        <p className="text-muted-foreground text-base md:text-sm">{t("notFound")}</p>
      )}
    </div>
  );
}

/** The client's program of blocks, then the current block with its schedule (PRD §8.5). */
function ClientPlanSections({ clientId, self }: { clientId: string; self: boolean }) {
  // Each part reloads when the other changes the current block.
  const [programVersion, setProgramVersion] = useState(0);
  const [currentVersion, setCurrentVersion] = useState(0);
  return (
    <div className="flex flex-col gap-8">
      <ClientProgram
        key={`program-${programVersion}`}
        clientId={clientId}
        self={self}
        onChanged={() => setCurrentVersion((v) => v + 1)}
      />
      <ClientPlanAssignment
        key={`current-${currentVersion}`}
        clientId={clientId}
        self={self}
        onAssigned={async () => setProgramVersion((v) => v + 1)}
      />
    </div>
  );
}

export function ClientPlanPage({ clientId }: { clientId: string }) {
  const t = useTranslations("ClientHub");
  return (
    <ClientSubPage clientId={clientId} title={t("pagePlan")}>
      {(who) => <ClientPlanSections clientId={clientId} self={who.self} />}
    </ClientSubPage>
  );
}

export function ClientNutritionPage({ clientId }: { clientId: string }) {
  const t = useTranslations("ClientHub");
  return (
    <ClientSubPage clientId={clientId} title={t("pageNutrition")}>
      {() => <NutritionTargetForm clientId={clientId} />}
    </ClientSubPage>
  );
}

export function ClientDigestPage({ clientId }: { clientId: string }) {
  const t = useTranslations("ClientHub");
  return (
    <ClientSubPage clientId={clientId} title={t("pageDigest")}>
      {() => <WithUnit>{(unit) => <WeeklyDigest clientId={clientId} unit={unit} />}</WithUnit>}
    </ClientSubPage>
  );
}

export function ClientHistoryPage({ clientId }: { clientId: string }) {
  const t = useTranslations("ClientHub");
  return (
    <ClientSubPage clientId={clientId} title={t("pageHistory")}>
      {(who) => <History clientId={clientId} name={who.name} self={who.self} />}
    </ClientSubPage>
  );
}

/** Pain flags to review first, then the full workout history. */
function History({ clientId, name, self }: { clientId: string; name: string; self: boolean }) {
  // Pain flags acknowledged here, so the workout history marks them too.
  const [acknowledged, setAcknowledged] = useState<ReadonlySet<string>>(new Set());
  return (
    <div className="flex flex-col gap-6">
      {!self && (
        <PainFlagsReview
          clientId={clientId}
          onAcknowledged={(noteId) => setAcknowledged((prev) => new Set([...prev, noteId]))}
        />
      )}
      <WithUnit>
        {(unit) => (
          <ClientSessions
            clientId={clientId}
            name={name}
            unit={unit}
            self={self}
            acknowledged={acknowledged}
          />
        )}
      </WithUnit>
    </div>
  );
}

export function ClientCoachingPage({ clientId }: { clientId: string }) {
  const t = useTranslations("ClientHub");
  const tClients = useTranslations("Clients");
  return (
    <ClientSubPage clientId={clientId} title={t("pageCoaching")}>
      {(who) =>
        who.self ? (
          // Coaching yourself has nothing to end (solo mode, PRD §19).
          <p className="text-muted-foreground text-base md:text-sm">{tClients("youDetail")}</p>
        ) : (
          <EndCoaching clientId={clientId} name={who.name} since={who.since} />
        )
      }
    </ClientSubPage>
  );
}

function EndCoaching({ clientId, name, since }: { clientId: string; name: string; since: string }) {
  const t = useTranslations("Clients");
  const tHub = useTranslations("ClientHub");
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "confirm" | "ending" | "failed">("idle");
  // After Cancel, focus goes back to the button that opened the confirmation.
  const [cancelled, setCancelled] = useState(false);

  async function end() {
    setStep("ending");
    try {
      const res = await api.coach.clients[":clientId"].$delete({ param: { clientId } });
      // 403: already not this coach's client (ended elsewhere). Either way it's gone.
      if (!res.ok && res.status !== 403) return setStep("failed");
      router.replace(`${CLIENTS_PATH}?ended=1`);
    } catch {
      setStep("failed");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-base md:text-sm">
        {tHub("coachingSince", { since })}
      </p>

      {step === "failed" && <ErrorNotice>{t("endFailed")}</ErrorNotice>}

      {step === "idle" || step === "failed" ? (
        <Button
          ref={cancelled ? focusOnMount : undefined}
          variant="destructive"
          className="h-11 w-full rounded-full md:w-auto md:self-start md:px-5"
          onClick={() => setStep("confirm")}
        >
          {t("end")}
        </Button>
      ) : (
        <section
          aria-labelledby="end-coaching-title"
          className="bg-surface border-danger flex flex-col gap-3 rounded-2xl border p-5"
        >
          <h2
            id="end-coaching-title"
            ref={focusOnMount}
            tabIndex={-1}
            className="font-semibold outline-none"
          >
            {t("endConfirm", { name })}
          </h2>
          <p className="text-muted-foreground text-base md:text-sm">{t("endExplain")}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              variant="destructive"
              className="h-11 w-full rounded-full sm:w-auto sm:px-5"
              focusableWhenDisabled
              disabled={step === "ending"}
              onClick={() => void end()}
            >
              {step === "ending" ? t("ending") : t("endConfirmButton")}
            </Button>
            <Button
              variant="outline"
              className="h-11 w-full rounded-full sm:w-auto sm:px-5"
              disabled={step === "ending"}
              onClick={() => {
                setCancelled(true);
                setStep("idle");
              }}
            >
              {t("cancel")}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
