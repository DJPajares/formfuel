"use client";

import { ArrowLeft, ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, type Ref, useEffect, useState } from "react";
import { isSolo, useMe } from "@/components/me-provider";
import { ErrorState, LoadingState } from "@/components/states";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

export const CLIENTS_PATH = "/coach/clients";

/** A client's dashboard: the entry point to their sub-pages. */
export const dashboardHref = (clientId: string) => `${CLIENTS_PATH}?client=${clientId}`;

/** One of a client's sub-pages (PRD §13). */
export const clientPageHref = (
  clientId: string,
  page: "plan" | "nutrition" | "history" | "digest" | "coaching",
) => `${CLIENTS_PATH}/${clientId}/${page}`;

export interface ClientIdentity {
  clientId: string;
  name: string;
  /** False when `name` only says that there is none. */
  named: boolean;
  /** "Coaching since …", or the solo explainer for yourself. */
  since: string;
  /** Solo mode: the coach's own entry (PRD §19). */
  self: boolean;
}

type IdentityLoad =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "missing" }
  | { kind: "ready"; who: ClientIdentity };

/** Who a client page is about: one of the coach's active clients, or yourself in solo mode. */
export function useClientIdentity(clientId: string): [IdentityLoad, () => void] {
  const t = useTranslations("Clients");
  const format = useFormatter();
  const { state } = useMe();
  const selfId = state.kind === "ready" && isSolo(state.me) ? state.me.id : null;
  const [result, setResult] = useState<{ key: string; load: IdentityLoad } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${clientId}:${attempt}`;
  const isSelf = selfId === clientId;

  useEffect(() => {
    if (isSelf || state.kind !== "ready") return;
    let active = true;
    void (async () => {
      let load: IdentityLoad;
      try {
        const res = await api.coach.clients.$get();
        if (!res.ok) {
          load = { kind: "failed" };
        } else {
          const clients = await res.json();
          const found = clients.find((c) => c.clientId === clientId);
          load = found
            ? {
                kind: "ready",
                who: {
                  clientId,
                  name: found.name || t("unnamed"),
                  named: Boolean(found.name),
                  since: t("since", {
                    date: format.dateTime(new Date(found.since), { dateStyle: "medium" }),
                  }),
                  self: false,
                },
              }
            : { kind: "missing" };
        }
      } catch {
        load = { kind: "failed" };
      }
      if (active) setResult({ key, load });
    })();
    return () => {
      active = false;
    };
  }, [clientId, isSelf, key, state.kind, t, format]);

  const retry = () => setAttempt((n) => n + 1);
  if (isSelf) {
    return [
      {
        kind: "ready",
        who: { clientId, name: t("you"), named: true, since: t("youDetail"), self: true },
      },
      retry,
    ];
  }
  return [result?.key === key ? result.load : { kind: "loading" }, retry];
}

/** The back link every client page opens with. */
export function BackLink({
  href,
  label,
  ariaLabel,
}: {
  href: string;
  label: string;
  ariaLabel?: string;
}) {
  return (
    <Link
      href={href}
      aria-label={ariaLabel}
      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex min-h-11 items-center gap-1.5 self-start rounded-full text-sm font-semibold outline-none focus-visible:ring-2"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {label}
    </Link>
  );
}

/** The header of a page you step into: a round back button, the title, and its few actions. */
export function SubPageHeader({
  title,
  description,
  backHref,
  backLabel,
  backClassName,
  actions,
  headingRef,
}: {
  title: string;
  description?: string;
  backHref: string;
  /** Where back goes, for screen readers. */
  backLabel: string;
  backClassName?: string;
  actions?: ReactNode;
  /** For moving focus to the title. */
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <header className="flex min-h-11 items-center gap-3">
      <Link
        href={backHref}
        aria-label={backLabel}
        className={buttonVariants({
          variant: "secondary",
          size: "icon",
          className: cn("size-11 rounded-full", backClassName),
        })}
      >
        <ChevronLeft className="size-5.5" aria-hidden="true" />
      </Link>
      <div className="min-w-0 flex-1">
        <h1
          ref={headingRef}
          tabIndex={headingRef ? -1 : undefined}
          className="line-clamp-2 text-2xl leading-tight wrap-break-word font-bold tracking-tight outline-none md:text-3xl"
        >
          {title}
        </h1>
        {description && (
          <p className="text-muted-foreground truncate text-base tabular-nums">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

/**
 * A client's sub-page (plan, nutrition, history, digest, coaching): its header with the way back to
 * their dashboard, then the page itself once it's known who the client is. Without a `title` the
 * page brings its own header.
 */
export function ClientSubPage({
  clientId,
  title,
  children,
}: {
  clientId: string;
  title?: string;
  children: (who: ClientIdentity) => ReactNode;
}) {
  const t = useTranslations("Clients");
  const [load, retry] = useClientIdentity(clientId);

  if (load.kind === "loading") return <LoadingState rows={2} />;
  if (load.kind === "failed") {
    return (
      <div className="flex flex-col gap-4">
        <BackLink href={CLIENTS_PATH} label={t("back")} />
        <ErrorState title={t("loadFailedTitle")} description={t("loadFailed")} onRetry={retry} />
      </div>
    );
  }
  if (load.kind === "missing") {
    return (
      <div className="flex flex-col gap-4">
        <BackLink href={CLIENTS_PATH} label={t("back")} />
        <p className="text-muted-foreground text-base md:text-sm">{t("notFound")}</p>
      </div>
    );
  }
  const { who } = load;
  return (
    <div className="flex w-full flex-col gap-5">
      {title && (
        <SubPageHeader
          title={title}
          description={who.name}
          backHref={dashboardHref(clientId)}
          backLabel={t("backTo", { name: who.name })}
        />
      )}
      {children(who)}
    </div>
  );
}
