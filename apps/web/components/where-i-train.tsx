"use client";

import { MapPin } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { useMe } from "@/components/me-provider";
import { useAvailability } from "@/lib/offline/availability";

/** On Profile: the person's gyms, read-only. They're edited in Settings. */
export function WhereITrainCard() {
  const t = useTranslations("Gyms");
  const { state } = useMe();
  const clientId = state.kind === "ready" ? state.me.id : null;
  const availability = useAvailability(clientId);
  const id = useId();
  if (!availability) return null;
  const { gyms, byExercise } = availability;
  const countFor = (gymId: string) =>
    [...byExercise.values()].filter((sets) => sets.gymIds.includes(gymId)).length;

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="bg-surface flex flex-col gap-3 rounded-xl border p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={`${id}-heading`} className="font-semibold">
          {t("profileTitle")}
        </h2>
        <Link
          href="/settings#gyms"
          className="text-primary focus-visible:ring-ring flex min-h-11 items-center rounded-md text-sm font-medium outline-none focus-visible:ring-3"
        >
          {gyms.length === 0 ? t("profileAdd") : t("profileEdit")}
        </Link>
      </div>
      {gyms.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("profileEmpty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {gyms.map((gym) => (
            <li
              key={gym.id}
              className="bg-surface-raised flex min-h-12 items-center gap-3 rounded-xl px-3 py-2"
            >
              <MapPin className="text-primary size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate font-medium">{gym.name}</span>
              <span className="text-muted-foreground shrink-0 text-sm">
                {t("exerciseCount", { count: countFor(gym.id) })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
