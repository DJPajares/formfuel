"use client";

import { GYM_LIMITS, type GymRecord, isUnset } from "@formfuel/shared";
import { ChevronRight, Ellipsis, MapPin, Plus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { useMe } from "@/components/me-provider";
import { SectionHeading } from "@/components/section-heading";
import { useOnline } from "@/components/sync-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  addGym,
  type GymEditResult,
  removeGym,
  renameGym,
  useAvailability,
  useAvailabilityRows,
} from "@/lib/offline/availability";

export const AVAILABILITY_HREF = "/settings/exercises";

/** A one-line form for a gym's name, used to add one and to rename one. */
function GymNameForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: string;
  submitLabel: string;
  onSubmit: (name: string) => Promise<GymEditResult>;
  onCancel: () => void;
}) {
  const t = useTranslations("Gyms");
  const id = useId();
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<GymEditResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // The form opens on a tap of Add or Rename, so typing can start at once.
  useEffect(() => inputRef.current?.focus(), []);

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim() || busy) return;
        setBusy(true);
        void onSubmit(name).then((result) => {
          setBusy(false);
          if (result !== "ok") setError(result);
        });
      }}
    >
      <label htmlFor={id} className="sr-only">
        {t("nameLabel")}
      </label>
      <div className="flex gap-2">
        <Input
          id={id}
          ref={inputRef}
          value={name}
          maxLength={GYM_LIMITS.nameMaxLength}
          placeholder={t("namePlaceholder")}
          aria-invalid={error !== null || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="h-11 min-w-0 flex-1 rounded-full px-4 text-base md:text-sm"
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") onCancel();
          }}
        />
        <Button type="submit" disabled={busy || !name.trim()} className="h-11 rounded-full px-5">
          {submitLabel}
        </Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-danger px-1 text-sm">
          {t(`error.${error === "ok" ? "failed" : error}`, { max: GYM_LIMITS.maxPerUser })}
        </p>
      )}
    </form>
  );
}

function GymRow({ clientId, gym, count }: { clientId: string; gym: GymRecord; count: number }) {
  const t = useTranslations("Gyms");
  const online = useOnline();
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);

  if (renaming) {
    return (
      <li className="px-2 py-2">
        <GymNameForm
          initial={gym.name}
          submitLabel={t("save")}
          onSubmit={async (name) => {
            const result = await renameGym(clientId, gym.id, name);
            if (result === "ok") setRenaming(false);
            return result;
          }}
          onCancel={() => setRenaming(false)}
        />
      </li>
    );
  }

  return (
    <li className="flex min-h-14 items-center gap-3 px-3">
      <span className="bg-primary/15 text-primary grid size-9 shrink-0 place-items-center rounded-xl">
        <MapPin className="size-4" aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{gym.name}</span>
        <span className="text-muted-foreground text-sm">{t("exerciseCount", { count })}</span>
      </span>
      <Popover
        open={menu}
        onOpenChange={(open) => {
          setMenu(open);
          if (!open) {
            setConfirming(false);
            setFailed(false);
          }
        }}
      >
        <PopoverTrigger
          aria-label={t("moreFor", { name: gym.name })}
          className="text-muted-foreground hover:text-foreground hover:bg-surface-raised focus-visible:ring-ring grid size-11 place-items-center rounded-xl outline-none focus-visible:ring-3"
        >
          <Ellipsis className="size-5" aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent align="end" className="bg-card w-60 rounded-2xl p-1.5 shadow-xl">
          {confirming ? (
            <div className="flex flex-col gap-2 p-2">
              <p className="text-sm">{t("removeConfirm", { name: gym.name })}</p>
              {failed && (
                <p role="alert" className="text-danger text-sm">
                  {t("error.failed")}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 rounded-full px-4"
                  onClick={() => setConfirming(false)}
                >
                  {t("cancel")}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  className="h-10 rounded-full px-4"
                  disabled={!online}
                  onClick={() =>
                    void removeGym(clientId, gym.id).then((result) => {
                      if (result === "ok") setMenu(false);
                      else setFailed(true);
                    })
                  }
                >
                  {t("remove")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col">
              <Button
                type="button"
                variant="ghost"
                className="h-11 justify-start rounded-xl px-3"
                disabled={!online}
                onClick={() => {
                  setMenu(false);
                  setRenaming(true);
                }}
              >
                {t("rename")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="text-danger hover:text-danger h-11 justify-start rounded-xl px-3"
                disabled={!online}
                onClick={() => setConfirming(true)}
              >
                {t("remove")}
              </Button>
              {!online && <p className="text-muted-foreground px-3 py-2 text-xs">{t("offline")}</p>}
            </div>
          )}
        </PopoverContent>
      </Popover>
    </li>
  );
}

/** Settings › Where you train: the person's gyms, and the way into each exercise's gyms. */
export function GymsSection() {
  const t = useTranslations("Gyms");
  const { state } = useMe();
  const clientId = state.kind === "ready" ? state.me.id : null;
  const availability = useAvailability(clientId);
  const rows = useAvailabilityRows(clientId);
  const online = useOnline();
  const id = useId();
  const [adding, setAdding] = useState(false);

  if (!clientId) return null;
  const gyms = availability?.gyms ?? [];
  const named = (rows ?? []).filter((row) => row.name !== null);
  const setCount = named.filter(
    (row) => !isUnset(availability?.byExercise.get(row.exerciseId)),
  ).length;
  const countFor = (gymId: string) =>
    [...(availability?.byExercise.values() ?? [])].filter((sets) => sets.gymIds.includes(gymId))
      .length;
  const full = gyms.length >= GYM_LIMITS.maxPerUser;

  return (
    <section
      id="gyms"
      aria-labelledby={`${id}-heading`}
      className="flex scroll-mt-20 flex-col gap-2.5"
    >
      <SectionHeading id={`${id}-heading`}>{t("title")}</SectionHeading>
      <p className="text-muted-foreground mx-1 -mt-1 text-sm">{t("description")}</p>
      <div className="bg-card flex flex-col rounded-2xl border p-1.5">
        {gyms.length > 0 && (
          <ul aria-labelledby={`${id}-heading`} className="flex flex-col">
            {gyms.map((gym) => (
              <GymRow key={gym.id} clientId={clientId} gym={gym} count={countFor(gym.id)} />
            ))}
          </ul>
        )}
        {adding ? (
          <div className="px-2 py-2">
            <GymNameForm
              initial=""
              submitLabel={t("add")}
              onSubmit={async (name) => {
                const result = await addGym(clientId, name);
                if (result === "ok") setAdding(false);
                return result;
              }}
              onCancel={() => setAdding(false)}
            />
          </div>
        ) : (
          !full && (
            <Button
              type="button"
              variant="ghost"
              disabled={!online}
              className="text-primary hover:text-primary h-14 justify-start gap-3 rounded-xl px-3 text-base font-medium md:text-sm"
              onClick={() => setAdding(true)}
            >
              <span className="border-primary/50 grid size-9 place-items-center rounded-xl border border-dashed">
                <Plus className="size-4" aria-hidden="true" />
              </span>
              {online ? t("addGym") : t("addGymOffline")}
            </Button>
          )
        )}
      </div>
      <Link
        href={AVAILABILITY_HREF}
        className="bg-card hover:bg-surface-raised focus-visible:ring-ring flex min-h-16 items-center gap-3 rounded-2xl border px-4 py-3 outline-none focus-visible:ring-3"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium">{t("availabilityLink")}</span>
          <span className="text-muted-foreground text-sm">
            {named.length === 0
              ? t("availabilityEmpty")
              : t("availabilitySummary", { set: setCount, total: named.length })}
          </span>
        </span>
        <ChevronRight className="text-muted-foreground size-5" aria-hidden="true" />
      </Link>
    </section>
  );
}
