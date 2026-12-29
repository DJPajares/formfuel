"use client";

import {
  Apple,
  CircleUser,
  ClipboardList,
  CloudOff,
  Dumbbell,
  Library,
  ListChecks,
  type LucideIcon,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, useContext, useEffect } from "react";
import {
  type Me,
  rememberView,
  useMe,
  type View,
  VIEW_HOME,
  viewsFor,
} from "@/components/me-provider";
import { AccountMenu } from "@/components/account-menu";
import { BrandMark } from "@/components/brand-mark";
import { useInbox } from "@/components/inbox";
import { NavBubble } from "@/components/nav-bubble";
import { NamePrompt } from "@/components/name-prompt";
import { ErrorState, LoadingState } from "@/components/states";
import { OfflineStatus, useOnline } from "@/components/sync-status";
import { EmptyState } from "@/components/empty-state";
import { PageScrollShadow } from "@/components/page-scroll-shadow";
import { cn } from "@/lib/utils";

type NavKey = "today" | "plan" | "nutrition" | "profile" | "clients" | "plans" | "exercises";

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
    { key: "profile", href: "/coach/profile", icon: CircleUser },
  ],
};

/** The phone's account button, which each main page's title carries (the sidebar has its own). */
const PageAccount = createContext<ReactNode>(null);

/** What a client without a coach can still open: the workouts they logged (PRD §3.6). */
const isHistory = (view: View, pathname: string) =>
  view === "client" && /^\/profile\/progress(\/|$)/.test(pathname);

/** Where the user may be: `ok`, or where to send them instead. */
function access(view: View, me: Me, pathname: string): { ok: true } | { ok: false; to: string } {
  const views = viewsFor(me);
  if (views.length === 0) {
    return isHistory(view, pathname) ? { ok: true } : { ok: false, to: "/welcome" };
  }
  if (!views.includes(view)) return { ok: false, to: VIEW_HOME[views[0]!] };
  return { ok: true };
}

/** Pages that edit the name in place, so the name prompt stays off them. */
const ACCOUNT_PAGES = ["/profile", "/coach/profile"];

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

  const verdict = state.kind === "ready" ? access(view, state.me, pathname) : undefined;
  const redirectTo =
    state.kind === "signedOut" ? "/sign-in" : verdict && !verdict.ok ? verdict.to : undefined;

  useEffect(() => {
    if (redirectTo) router.replace(redirectTo);
    else if (state.kind === "ready") rememberView(view);
  }, [redirectTo, router, state.kind, view]);

  const me = state.kind === "ready" && !redirectTo ? state.me : undefined;
  // One inbox for both copies of the account menu (page title on phone, sidebar from tablet up).
  const inbox = useInbox();
  // Live workout mode takes the whole screen (PRD §9.1): no navigation, its own header and main.
  const fullscreen = view === "client" && pathname.startsWith("/workout/");
  // Without a coach the destinations are closed, so past workouts show without the navigation.
  const noNav = me !== undefined && viewsFor(me).length === 0;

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

  if (noNav) {
    return (
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1200px] px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] outline-none md:px-6 lg:px-10"
      >
        {content}
      </main>
    );
  }

  const isCoach = view === "coach";
  const isCurrent = ({ href }: { href: string }) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <a
        href="#main"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-lg px-4 py-3 font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t("skip")}
      </a>

      {/* Keeps page content from scrolling under an installed app's status bar. It is 0 px tall in a
          browser tab. */}
      <div
        aria-hidden="true"
        className="bg-background/95 fixed inset-x-0 top-0 z-30 h-[env(safe-area-inset-top)] backdrop-blur md:left-24 lg:left-64"
      />

      <nav
        aria-label={t(isCoach ? "coachLabel" : "clientLabel")}
        className="bg-background fixed inset-x-0 bottom-0 z-20 h-(--shell-bottom) pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))] md:sticky md:top-0 md:flex md:h-dvh md:w-24 md:flex-none md:flex-col md:gap-4 md:overflow-y-auto md:px-0 md:pt-[calc(1rem+env(safe-area-inset-top))] md:pb-[calc(1rem+env(safe-area-inset-bottom))] lg:w-64 lg:px-3"
      >
        <div className="hidden flex-col gap-3 md:flex md:px-2 lg:px-3">
          <span className="flex flex-col items-center justify-center gap-1.5 text-lg font-semibold lg:flex-row lg:justify-start lg:gap-2">
            <span className="flex items-center gap-2.5">
              <BrandMark className="h-7 lg:h-6" />
              <span className="hidden lg:inline">{tApp("name")}</span>
            </span>
            {isCoach && (
              <span className="bg-coach/15 text-coach inline-flex items-center rounded-full px-2.5 py-1 text-sm leading-none font-semibold">
                {t("coachLabel")}
              </span>
            )}
          </span>
          <OfflineStatus className="px-1 lg:px-0" />
        </div>
        <div className="relative isolate mx-auto max-w-md md:mx-0 md:max-w-none">
          <NavBubble index={NAV[view].findIndex(isCurrent)} coach={isCoach} />
          <ul className="grid grid-cols-4 px-5 md:flex md:flex-col md:gap-1 md:px-2 lg:px-0">
            {NAV[view].map((item) => {
              const { key, href, icon: Icon } = item;
              const current = isCurrent(item);
              return (
                // On phone the current tab's icon sits on the circle; the others pass under it.
                <li key={key} className={cn(current && "relative z-2")}>
                  <Link
                    href={href}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "text-muted-foreground focus-visible:ring-ring flex h-16 flex-col items-center justify-center gap-1 rounded-2xl text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-inset",
                      "hover:text-foreground md:hover:bg-surface-raised lg:h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-full lg:px-3.5",
                      current && "text-foreground md:bg-surface-raised font-semibold",
                      // The circle stands out above the bar, and is part of the link there too.
                      current &&
                        "before:absolute before:-top-4.5 before:left-1/2 before:size-12 before:-translate-x-1/2 before:rounded-full md:before:hidden",
                    )}
                  >
                    <Icon
                      className={cn(
                        "ease-nav size-6 transition-[translate,color] duration-[350ms,150ms] md:transition-none lg:size-5",
                        // Waits for the circle to be under it.
                        current && "-translate-y-3.5 delay-75 md:translate-y-0",
                        current &&
                          (isCoach
                            ? "text-coach-foreground md:text-coach"
                            : "text-primary-foreground md:text-primary"),
                      )}
                      aria-hidden="true"
                    />
                    {t(key)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
        {me && (
          <div className="hidden md:mt-auto md:flex md:px-2 lg:px-0">
            <AccountMenu me={me} view={view} placement="sidebar" inbox={inbox} />
          </div>
        )}
      </nav>

      <main
        id="main"
        tabIndex={-1}
        className="min-w-0 flex-1 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(var(--shell-bottom)+2rem)] outline-none md:px-6 md:pt-[calc(1.5rem+env(safe-area-inset-top))] md:pb-6 lg:px-10 lg:pt-[calc(2rem+env(safe-area-inset-top))] lg:pb-8"
      >
        <PageScrollShadow>
          <div className="isolate mx-auto flex w-full max-w-[1200px] flex-col gap-6">
            {/* Both Profile pages edit the name in place already. */}
            {content === children && !ACCOUNT_PAGES.includes(pathname) && <NamePrompt />}
            <OfflineStatus className="px-1 md:hidden" />
            <PageAccount
              value={me && <AccountMenu me={me} view={view} placement="header" inbox={inbox} />}
            >
              {content}
            </PageAccount>
          </div>
        </PageScrollShadow>
      </main>
    </div>
  );
}

/**
 * A screen's title, with an optional one-line description and its main actions. On a phone the main
 * pages also carry the account button here; a page you step into opens with `SubPageHeader`, or
 * passes `account={false}`.
 */
export function PageHeader({
  title,
  description,
  actions,
  account = true,
  level: Heading = "h1",
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  account?: boolean;
  level?: "h1" | "h2";
}) {
  const accountMenu = useContext(PageAccount);
  return (
    <header className="flex flex-col gap-1">
      <div className="flex min-h-11 items-center justify-between gap-3 px-1 md:px-0">
        <Heading className="min-w-0 truncate text-3xl font-bold tracking-tight md:text-4xl">
          {title}
        </Heading>
        <div className="flex shrink-0 items-center gap-2">
          {actions}
          {account && accountMenu && <div className="md:hidden">{accountMenu}</div>}
        </div>
      </div>
      {description && <p className="text-muted-foreground px-1 md:px-0">{description}</p>}
    </header>
  );
}
