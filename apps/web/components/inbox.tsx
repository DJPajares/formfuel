"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { clientPageHref, dashboardHref } from "@/components/client-workspace";
import type { View } from "@/components/me-provider";
import { Button } from "@/components/ui/button";
import { PopoverTitle } from "@/components/ui/popover";
import { api } from "@/lib/api";
import { useShortDate } from "@/lib/short-date";
import { cn } from "@/lib/utils";

export interface InboxItem {
  id: string;
  kind:
    | "workoutFinished"
    | "painFlag"
    | "note"
    | "inviteAccepted"
    | "workoutsScheduled"
    | "workoutMoved"
    | "coachReplied";
  view: View;
  at: string;
  personId: string;
  personName: string;
  title: string | null;
  count: number | null;
  /** The workout's new date, for workoutMoved. */
  date: string | null;
  /** The workout it is about: a finished one, or the one with the note. */
  sessionId: string | null;
  unread: boolean;
}

export type InboxState =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "ready"; items: InboxItem[]; unread: Record<View, number> };

/**
 * The signed-in user's notifications (GET /me/inbox). Loads when the shell mounts and when the
 * app comes back to the foreground; `markSeen` clears the count on the server.
 */
export type Inbox = ReturnType<typeof useInbox>;

export function useInbox() {
  const [state, setState] = useState<InboxState>({ kind: "loading" });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    try {
      const res = await api.me.inbox.$get();
      if (!res.ok) throw new Error("inbox");
      const body = await res.json();
      if (id === latest.current) setState({ kind: "ready", ...body });
    } catch {
      // Offline or failed: keep what is showing, so the count doesn't flicker away.
      if (id === latest.current)
        setState((prev) => (prev.kind === "ready" ? prev : { kind: "failed" }));
    }
  }, []);

  /**
   * Marks the shown lines read: the server stores the newest line's time, so anything that
   * arrives later stays unread. Counts clear at once; each line keeps its mark until the next load.
   */
  const markSeen = useCallback(async (items: InboxItem[]) => {
    const newest = items[0]?.at;
    if (!newest) return;
    // A load already in flight would bring the old counts back; let this one win.
    latest.current += 1;
    setState((prev) =>
      prev.kind === "ready" ? { ...prev, unread: { coach: 0, client: 0 } } : prev,
    );
    try {
      await api.me.inbox.seen.$post({ json: { upTo: newest } });
    } catch {
      // The next load shows the count again; nothing is lost.
    }
  }, []);

  useEffect(() => {
    // The first load starts after mount, like a foreground return; state is set when it answers.
    void Promise.resolve().then(reload);
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reload]);

  const unreadTotal = state.kind === "ready" ? state.unread.coach + state.unread.client : 0;
  return { state, unreadTotal, reload, markSeen };
}

const focusOnMount = (element: HTMLElement | null) => element?.focus();

function hrefFor(item: InboxItem) {
  if (item.view === "client") {
    return item.sessionId ? `/profile/progress/${item.sessionId}` : "/plan/calendar";
  }
  if (item.sessionId) return `${clientPageHref(item.personId, "history")}/${item.sessionId}`;
  if (item.kind === "workoutMoved") return clientPageHref(item.personId, "plan");
  return dashboardHref(item.personId);
}

/** The inbox inside the account popover: a back button, then the lines, newest first. */
export function InboxPanel({
  state,
  showView,
  onBack,
  onNavigate,
}: {
  state: InboxState;
  /** Tag each line Coach or Client, for people who use both views. */
  showView: boolean;
  onBack: () => void;
  onNavigate: () => void;
}) {
  const t = useTranslations("Inbox");
  const tNav = useTranslations("Nav");
  const format = useFormatter();
  const shortDate = useShortDate();
  const now = useNow({ updateInterval: 60_000 });

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        {/* Focus starts here, since the Inbox tile that had it is gone. */}
        <Button
          ref={focusOnMount}
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={t("back")}
          onClick={onBack}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <PopoverTitle className="text-base font-semibold">{t("title")}</PopoverTitle>
      </div>
      {state.kind === "loading" && (
        <p className="text-muted-foreground px-2 py-6 text-center text-sm">{t("loading")}</p>
      )}
      {state.kind === "failed" && (
        <p className="text-muted-foreground px-2 py-6 text-center text-sm">{t("failed")}</p>
      )}
      {state.kind === "ready" && state.items.length === 0 && (
        <p className="text-muted-foreground px-2 py-6 text-center text-sm">{t("empty")}</p>
      )}
      {state.kind === "ready" && state.items.length > 0 && (
        <ul className="flex max-h-[min(24rem,60dvh)] flex-col overflow-y-auto">
          {state.items
            .filter((item) => t.has(item.kind))
            .map((item) => (
              <li key={item.id}>
                <Link
                  href={hrefFor(item)}
                  onClick={onNavigate}
                  className="hover:bg-surface-raised focus-visible:ring-ring flex min-h-12 items-start gap-2.5 rounded-xl px-2 py-2 outline-none focus-visible:ring-3"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      item.unread ? "bg-primary" : "bg-transparent",
                    )}
                  />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className={cn("text-sm", item.unread && "font-semibold")}>
                      {item.unread && <span className="sr-only">{t("new")}</span>}
                      {t(
                        item.kind === "workoutFinished" && !item.title
                          ? "workoutFinishedUntitled"
                          : item.kind,
                        {
                          name: item.personName || t("someone"),
                          title: item.title ?? "",
                          count: item.count ?? 0,
                          date: item.date ? shortDate(item.date) : "",
                        },
                      )}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {showView
                        ? t("meta", {
                            view: tNav(item.view === "coach" ? "coachLabel" : "clientLabel"),
                            time: format.relativeTime(new Date(item.at), now),
                          })
                        : format.relativeTime(new Date(item.at), now)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
