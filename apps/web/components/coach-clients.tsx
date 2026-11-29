"use client";

import { ArrowLeft, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ListDetail } from "@/components/list-detail";
import { NutritionTargetForm } from "@/components/nutrition-target-form";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

interface ClientSummary {
  id: string;
  displayName: string;
  unitPreference: "kg" | "lb";
}

/** Coach Clients workspace: active client list and selected client's nutrition targets editor. */
export function CoachClients() {
  const t = useTranslations("Clients");
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (state !== "loading") return;
    let active = true;
    void api.clients
      .$get()
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) return setState("failed");
        const data = (await res.json()) as { clients: ClientSummary[] };
        if (!active) return;
        setClients(data.clients);
        setState("ready");
      })
      .catch(() => {
        if (active) setState("failed");
      });
    return () => {
      active = false;
    };
  }, [state]);

  if (state === "loading") return <LoadingState rows={3} />;
  if (state === "failed") {
    return (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={() => setState("loading")}
      />
    );
  }

  if (clients.length === 0) {
    return <EmptyState icon={Users} title={t("emptyTitle")} description={t("emptyBody")} />;
  }

  const selected = clients.find((c) => c.id === selectedId) ?? null;

  const list = (
    <ul className="flex flex-col gap-2">
      {clients.map((client) => {
        const active = selected?.id === client.id;
        return (
          <li key={client.id}>
            <button
              type="button"
              aria-current={active ? "true" : undefined}
              onClick={() => setSelectedId(client.id)}
              className={cn(
                "bg-card hover:bg-surface-raised focus-visible:ring-ring flex min-h-14 w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors outline-none focus-visible:ring-3",
                active && "border-primary bg-surface-raised/60",
              )}
            >
              <span className="truncate text-base font-medium">{client.displayName}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  const detail = selected ? (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 md:hidden"
          aria-label={t("backToClients")}
          onClick={() => setSelectedId(null)}
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </Button>
        <h2 className="text-xl font-semibold">{selected.displayName}</h2>
      </div>
      <NutritionTargetForm key={selected.id} clientId={selected.id} />
    </div>
  ) : undefined;

  return (
    <ListDetail
      list={list}
      detail={detail}
      emptyDetail={
        <p className="text-muted-foreground bg-surface rounded-lg border p-6 text-base md:text-sm">
          {t("selectClient")}
        </p>
      }
    />
  );
}
