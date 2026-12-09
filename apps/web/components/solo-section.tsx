"use client";

import { Dumbbell } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { isSolo, soloSetupHref, useMe } from "@/components/me-provider";
import { useOnline } from "@/components/sync-status";
import { buttonVariants } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/** On coach Settings: solo mode on or off (PRD §19). On, the user plans and logs their own
 * training; it pauses while they have an active coach. */
export function SoloSection() {
  const t = useTranslations("Solo");
  const { state, reload } = useMe();
  const online = useOnline();
  const [step, setStep] = useState<"idle" | "saving" | "failed">("idle");

  if (state.kind !== "ready") return null;
  const { me } = state;

  async function set(selfCoached: boolean) {
    setStep("saving");
    try {
      const res = await api.me.$patch({ json: { selfCoached } });
      if (!res.ok) return setStep("failed");
      await reload();
      setStep("idle");
    } catch {
      setStep("failed");
    }
  }

  const status = !me.selfCoached ? "off" : isSolo(me) ? "on" : "paused";

  return (
    <section
      aria-labelledby="solo-heading"
      className={cn(
        "bg-card flex flex-col gap-4 rounded-2xl border p-4 transition-colors md:p-5",
        status === "on" && "border-primary/45",
      )}
    >
      <div className="flex items-start gap-4">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-12 shrink-0 items-center justify-center rounded-xl",
            status === "on" && "bg-primary/15 text-primary",
            status === "off" && "bg-surface-raised text-muted-foreground",
            status === "paused" && "bg-warning/15 text-warning",
          )}
        >
          <Dumbbell className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="solo-heading" className="text-lg font-bold">
              {t("title")}
            </h2>
            {status === "paused" && (
              <span className="bg-warning/15 text-warning rounded-full px-2.5 py-0.5 text-sm font-medium">
                {t("paused")}
              </span>
            )}
          </div>
          <p
            id="solo-status"
            className="text-muted-foreground mt-1 text-base md:text-sm"
            aria-live="polite"
          >
            {t(`status_${status}`)}
          </p>
        </div>
        {/* The switch is 32 px tall; its hit area reaches 48 px (ui/switch). */}
        <Switch
          size="lg"
          className="mt-2"
          aria-labelledby="solo-heading"
          aria-describedby="solo-status"
          checked={me.selfCoached}
          disabled={step === "saving" || !online}
          onCheckedChange={(checked) => void set(checked)}
        />
      </div>
      {step === "failed" && <ErrorNotice>{t("saveFailed")}</ErrorNotice>}
      {status === "on" && (
        <Link
          href={soloSetupHref(me)}
          className={buttonVariants({ className: "h-12 w-full md:w-auto md:self-start md:px-6" })}
        >
          {t("setUp")}
        </Link>
      )}
    </section>
  );
}
