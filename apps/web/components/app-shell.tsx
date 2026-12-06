"use client";

import {
  Apple,
  ArrowLeftRight,
  CircleUser,
  ClipboardList,
  CloudOff,
  Dumbbell,
  Library,
  ListChecks,
  type LucideIcon,
  Settings,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect } from "react";
import {
  type Me,
  rememberView,
  useMe,
  type View,
  VIEW_HOME,
  viewsFor,
} from "@/components/me-provider";
import { BrandMark } from "@/components/brand-mark";
import { NamePrompt } from "@/components/name-prompt";
import { ErrorState, LoadingState } from "@/components/states";
import { OfflineStatus, useOnline } from "@/components/sync-status";
import { EmptyState } from "@/components/empty-state";
import { PageScrollShadow } from "@/components/page-scroll-shadow";
import { cn } from "@/lib/utils";

type NavKey =
  "today" | "plan" | "nutrition" | "profile" | "clients" | "plans" | "exercises" | "settings";

/** The same destinations on every layout (PRD §4.4). */
const NAV: Record<View, { key: NavKey; href: string; icon: LucideIcon }[]> = {
  client: [
    { key: "today", href: "/today", icon: Dumbbell },
    { key: "plan", href: "/plan", icon: ListChecks },
    { key: "nutrition", href: "/nutrition", icon: Apple },
    { key: "profile", href: "/profile", icon: CircleUser },
  ],
  coach: [
    { key: "clients", href: "/coach/clients", icon: Users },
    { key: "plans", href: "/coach/plans", icon: ClipboardList },
    { key: "exercises", href: "/coach/exercises", icon: Library },
    { key: "settings", href: "/coach/settings", icon: Settings },
  ],
};

const OTHER: Record<View, View> = { client: "coach", coach: "client" };

/** Where the user may be: `ok`, or where to send them instead. */
function access(view: View, me: Me): { ok: true } | { ok: false; to: string } {
  const views = viewsFor(me);
  if (views.length === 0) return { ok: false, to: "/welcome" };
  if (!views.includes(view)) return { ok: false, to: VIEW_HOME[views[0]!] };
  return { ok: true };
}

/** Moves between coach and client views; only shown to users with both capabilities. */
function ViewSwitch({ to, className }: { to: View; className?: string }) {
  const t = useTranslations("Nav");
  return (
    <Link
      href={VIEW_HOME[to]}
      className={cn(
        "text-muted-foreground hover:text-foreground hover:bg-surface-raised focus-visible:ring-ring flex items-center gap-2 rounded-lg text-sm font-medium outline-none focus-visible:ring-3",
        className,
      )}
    >
      <ArrowLeftRight className="size-4 shrink-0" aria-hidden="true" />
      {t(to === "coach" ? "switchToCoach" : "switchToClient")}
    </Link>
  );
}

/** Pages whose account section edits the name, so the name prompt stays off them. */
const ACCOUNT_PAGES = ["/profile", "/coach/settings"];

/**
 * The signed-in frame for one view: a bottom bar on phone, a rail on tablet and a sidebar on
 * desktop (PRD §4.3). One set of elements is restyled per breakpoint, so resizing or rotating
 * never remounts the page or loses its state.
 */
export function AppShell({ view, children }: { view: View; children: ReactNode }) {
  const t = useTranslations("Nav");
  const tApp = useTranslations("App");
  const tStates = useTranslations("States");
  const pathname = usePathname();
  const router = useRouter();
  const { state, reload } = useMe();
  const online = useOnline();

  const verdict = state.kind === "ready" ? access(view, state.me) : undefined;
  const redirectTo =
    state.kind === "signedOut" ? "/sign-in" : verdict && !verdict.ok ? verdict.to : undefined;

  useEffect(() => {
    if (redirectTo) router.replace(redirectTo);
    else if (state.kind === "ready") rememberView(view);
  }, [redirectTo, router, state.kind, view]);

  const canSwitch = state.kind === "ready" && viewsFor(state.me).includes(OTHER[view]);
  // Live workout mode takes the whole screen (PRD §9.1): no navigation, its own header and main.
  const fullscreen = view === "client" && pathname.startsWith("/workout/");

  let content: ReactNode = children;
  if (state.kind === "failed") {
    // Only reached when nothing is saved on this device yet; a loaded account is kept on failure.
    content = online ? (
      <ErrorState
        title={tStates("accountFailedTitle")}
        description={tStates("accountFailed")}
        onRetry={() => void reload()}
      />
    ) : (
      <EmptyState
        icon={CloudOff}
        title={tStates("offlineTitle")}
        description={tStates("offlineFirst")}
      />
    );
  } else if (state.kind === "loading" || redirectTo) {
    content = <LoadingState />;
  }

  if (fullscreen) {
    return (
      <div className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="bg-primary text-primary-foreground sr-only z-50 rounded-lg px-4 py-3 font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          {t("skip")}
        </a>
        {content}
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <a
        href="#main"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-lg px-4 py-3 font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t("skip")}
      </a>

      <header className="bg-background/95 sticky top-0 z-20 flex min-h-(--shell-top) items-center justify-between gap-3 border-b px-4 pt-[env(safe-area-inset-top)] backdrop-blur md:hidden">
        <span className="flex items-center gap-2 font-semibold">
          <BrandMark className="h-5" />
          {tApp("name")}
        </span>
        <div className="flex items-center gap-3">
          <OfflineStatus short />
          {canSwitch && <ViewSwitch to={OTHER[view]} className="min-h-11 px-2" />}
        </div>
      </header>

      <nav
        aria-label={t(view === "coach" ? "coachLabel" : "clientLabel")}
        className="bg-surface fixed inset-x-0 bottom-0 z-20 border-t pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:flex md:h-dvh md:w-24 md:overflow-y-auto md:flex-none md:flex-col md:gap-4 md:border-t-0 md:border-r md:py-4 md:pb-4 lg:w-64 lg:px-3"
      >
        <div className="hidden flex-col gap-3 md:flex md:px-2 lg:px-3">
          <span className="flex items-center justify-center gap-2.5 text-lg font-semibold lg:justify-start">
            <BrandMark className="h-7 lg:h-6" />
            <span className="hidden lg:inline">{tApp("name")}</span>
          </span>
          {canSwitch && (
            <ViewSwitch
              to={OTHER[view]}
              className="min-h-11 flex-col justify-center p-2 text-center lg:flex-row lg:justify-start lg:px-3 lg:text-left"
            />
          )}
          <OfflineStatus className="px-1 lg:px-0" />
        </div>
        <ul className="grid grid-cols-4 md:flex md:flex-col md:gap-1 md:px-2 lg:px-0">
          {NAV[view].map(({ key, href, icon: Icon }) => {
            const current = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <li key={key}>
                <Link
                  href={href}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "text-muted-foreground focus-visible:ring-ring flex h-16 flex-col items-center justify-center gap-1 rounded-lg text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-inset",
                    "hover:text-foreground md:hover:bg-surface-raised lg:h-11 lg:flex-row lg:justify-start lg:gap-3 lg:px-3",
                    current && "text-foreground md:bg-surface-raised font-semibold",
                  )}
                >
                  <Icon
                    className={cn("size-6 lg:size-5", current && "text-primary")}
                    aria-hidden="true"
                  />
                  {t(key)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <main
        id="main"
        tabIndex={-1}
        className="min-w-0 flex-1 px-4 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))] outline-none md:px-6 md:py-6 lg:px-10 lg:py-8"
      >
        <PageScrollShadow>
          <div className="isolate mx-auto flex w-full max-w-[1200px] flex-col gap-6">
            {/* Profile and Settings have the name field already, in the account section. */}
            {content === children && !ACCOUNT_PAGES.includes(pathname) && <NamePrompt />}
            {content}
          </div>
        </PageScrollShadow>
      </main>
    </div>
  );
}

/** A screen's title, with an optional one-line description. */
export function PageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
      {description && <p className="text-muted-foreground">{description}</p>}
    </div>
  );
}
