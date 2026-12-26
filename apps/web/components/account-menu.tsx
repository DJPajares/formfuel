"use client";

import { initialsOf } from "@formfuel/shared";
import {
  Bell,
  Check,
  ChevronRight,
  ChevronsUpDown,
  ClipboardList,
  Dumbbell,
  LogOut,
  Moon,
  Settings,
  Sun,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { type Inbox, InboxPanel } from "@/components/inbox";
import { type Me, type View, VIEW_HOME, viewsFor } from "@/components/me-provider";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { signOut } from "@/lib/sign-out";
import { setThemePref, useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const SETTINGS_HREF: Record<View, string> = { client: "/settings", coach: "/coach/settings" };
const VIEWS: View[] = ["coach", "client"];

/**
 * Role-shaped avatar: a circle in Client view and a squircle with a corner coach emblem in Coach
 * view, so the active role reads by both shape and color.
 */
function Avatar({
  name,
  view,
  ringClassName = "ring-surface",
  className,
}: {
  name: string;
  view: View;
  ringClassName?: string;
  className?: string;
}) {
  const initials = initialsOf(name);
  const isCoach = view === "coach";
  return (
    <span aria-hidden="true" className="relative inline-flex shrink-0">
      <span
        className={cn(
          "flex shrink-0 items-center justify-center border font-semibold motion-safe:transition-[border-radius,background-color,color,border-color]",
          isCoach
            ? "bg-coach/10 text-coach border-coach/40 rounded-xl"
            : "bg-primary/15 text-primary border-primary/30 rounded-full",
          className,
        )}
      >
        {initials || <UserRound className="size-1/2" />}
      </span>
      {isCoach && (
        <span
          className={cn(
            "bg-coach text-coach-foreground absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-md ring-2",
            ringClassName,
          )}
        >
          <ClipboardList className="size-2.5" strokeWidth={2.75} />
        </span>
      )}
    </span>
  );
}

/**
 * The account popover: the user's name and theme toggle, stacked Coach/Client workspace rows (for
 * users with both), Notifications, Settings, and Sign out. `placement` is where its avatar button
 * sits: the phone header, or the foot of the tablet rail and desktop sidebar.
 */
export function AccountMenu({
  me,
  view,
  placement,
  inbox,
}: {
  me: Me;
  view: View;
  placement: "header" | "sidebar";
  /** One inbox for the shell, shared by the header and sidebar copies of this menu. */
  inbox: Inbox;
}) {
  const t = useTranslations("AccountMenu");
  const tNav = useTranslations("Nav");
  const tAccount = useTranslations("Account");
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<"menu" | "inbox">("menu");
  const [signOutStatus, setSignOutStatus] = useState<"idle" | "signingOut" | "failed">("idle");
  const backToMenu = useRef(false);
  const count = inbox.unreadTotal;
  const views = viewsFor(me);
  const canSwitch = views.length > 1;
  const isCoach = view === "coach";
  const name = me.displayName.trim();
  const viewName = tNav(isCoach ? "coachLabel" : "clientLabel");
  const nextTheme = theme === "dark" ? "light" : "dark";
  const triggerRing = placement === "header" ? "ring-background" : "ring-surface";

  async function handleSignOut() {
    if (signOutStatus === "signingOut") return;
    setSignOutStatus("signingOut");
    try {
      await signOut();
    } catch {
      setSignOutStatus("failed");
      return;
    }
    setSignOutStatus("idle");
    setOpen(false);
  }

  const actionRow =
    "hover:bg-surface-raised dark:hover:bg-surface-raised focus-visible:ring-ring flex h-11 w-full items-center gap-3 rounded-xl px-2.5 text-sm font-medium outline-none focus-visible:ring-3 motion-safe:transition-colors";

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Each opening starts on the menu, with the latest count.
        if (next) {
          setPanel("menu");
          setSignOutStatus((current) => (current === "failed" ? "idle" : current));
          void inbox.reload();
        }
      }}
    >
      <PopoverTrigger
        aria-label={t("open", { name: name || t("you"), view: viewName, count })}
        className={cn(
          "hover:bg-surface-raised focus-visible:ring-ring data-popup-open:bg-surface-raised flex items-center outline-none focus-visible:ring-3",
          placement === "header"
            ? canSwitch
              ? "min-h-11 justify-center gap-1.5 rounded-full px-1.5"
              : "size-11 justify-center rounded-full"
            : "min-h-12 w-full flex-col justify-center gap-1.5 rounded-xl p-1.5 text-center lg:flex-row lg:justify-start lg:gap-3 lg:px-2 lg:text-left",
        )}
      >
        {placement === "header" && canSwitch && (
          <ChevronsUpDown className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
        )}
        <span className="relative">
          <Avatar name={name} view={view} ringClassName={triggerRing} className="size-9 text-sm" />
          {count > 0 && (
            <span
              aria-hidden="true"
              className={cn(
                "bg-primary absolute -top-0.5 -right-0.5 size-3 rounded-full ring-2",
                triggerRing,
              )}
            />
          )}
        </span>
        {placement === "sidebar" && canSwitch && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-xs font-medium lg:hidden",
              isCoach ? "text-coach" : "text-muted-foreground",
            )}
          >
            {viewName}
            <ChevronsUpDown className="text-muted-foreground size-3 shrink-0" aria-hidden="true" />
          </span>
        )}
        {placement === "sidebar" && (
          <>
            <span className="hidden min-w-0 flex-1 flex-col lg:flex">
              <span className="truncate text-sm font-semibold">{name || t("you")}</span>
              <span className="flex items-center gap-1.5 text-xs">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    isCoach ? "bg-coach" : "bg-primary",
                  )}
                />
                <span className={cn(isCoach ? "text-coach font-medium" : "text-muted-foreground")}>
                  {viewName}
                </span>
              </span>
            </span>
            {canSwitch && (
              <ChevronsUpDown
                className="text-muted-foreground hidden size-4 shrink-0 lg:block"
                aria-hidden="true"
              />
            )}
          </>
        )}
      </PopoverTrigger>
      <PopoverContent
        side={placement === "header" ? "bottom" : "inline-end"}
        align="end"
        sideOffset={8}
        className="bg-card max-h-(--available-height) w-72 gap-2.5 overflow-y-auto rounded-3xl p-2 shadow-xl"
      >
        {panel === "inbox" ? (
          <InboxPanel
            state={inbox.state}
            showView={canSwitch}
            onBack={() => {
              backToMenu.current = true;
              setPanel("menu");
            }}
            onNavigate={() => setOpen(false)}
          />
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 px-2 pt-1.5 pb-0.5">
              <div className="min-w-0 flex-1">
                <PopoverTitle className="truncate text-base font-semibold">
                  {name || t("you")}
                </PopoverTitle>
                <p className={cn("text-sm font-medium", isCoach ? "text-coach" : "text-primary")}>
                  {t(isCoach ? "coachWorkspace" : "clientWorkspace")}
                </p>
              </div>
              <Button
                variant="secondary"
                size="icon"
                className="size-11 shrink-0 rounded-xl lg:size-9"
                aria-label={t("themeTile", { current: theme })}
                onClick={() => {
                  setThemePref(nextTheme);
                  setOpen(false);
                }}
              >
                {theme === "dark" ? (
                  <Moon className="size-4" aria-hidden="true" />
                ) : (
                  <Sun className="size-4" aria-hidden="true" />
                )}
              </Button>
            </div>
            {canSwitch && (
              <nav
                aria-label={t("viewLabel")}
                className="bg-surface-raised flex flex-col gap-1 rounded-2xl p-1"
              >
                {VIEWS.map((option) => {
                  const active = option === view;
                  const optionIsCoach = option === "coach";
                  return (
                    <Link
                      key={option}
                      href={VIEW_HOME[option]}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "focus-visible:ring-ring flex min-h-13 items-center gap-2.5 rounded-xl border p-2 text-left outline-none focus-visible:ring-3 motion-safe:transition-colors",
                        active
                          ? optionIsCoach
                            ? "bg-card border-coach/40 shadow-xs"
                            : "bg-card border-primary/35 shadow-xs"
                          : "hover:bg-card/60 border-transparent",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex size-9 shrink-0 items-center justify-center",
                          optionIsCoach
                            ? "bg-coach/10 text-coach rounded-xl"
                            : "bg-primary/15 text-primary rounded-full",
                        )}
                      >
                        {optionIsCoach ? (
                          <ClipboardList className="size-4" />
                        ) : (
                          <Dumbbell className="size-4" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm leading-tight font-semibold">
                          {tNav(optionIsCoach ? "coachLabel" : "clientLabel")}
                        </span>
                        <span className="text-muted-foreground mt-0.5 block text-xs leading-tight">
                          {t(optionIsCoach ? "coachHint" : "clientHint")}
                        </span>
                      </span>
                      {active && (
                        <Check
                          className={cn(
                            "size-4 shrink-0",
                            optionIsCoach ? "text-coach" : "text-primary",
                          )}
                          aria-hidden="true"
                        />
                      )}
                    </Link>
                  );
                })}
              </nav>
            )}
            <div className="flex flex-col gap-0.5">
              <Button
                variant="ghost"
                className={cn(actionRow, "justify-start font-medium")}
                aria-label={t("inboxTile", { count })}
                ref={(element) => {
                  // Coming back from Notifications, focus returns to the row that opened it.
                  if (element && backToMenu.current) {
                    backToMenu.current = false;
                    element.focus();
                  }
                }}
                onClick={() => {
                  setPanel("inbox");
                  if (count > 0 && inbox.state.kind === "ready") {
                    void inbox.markSeen(inbox.state.items);
                  }
                }}
              >
                <Bell className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 text-left">{t("inbox")}</span>
                {count > 0 && (
                  <span
                    aria-hidden="true"
                    className="bg-primary text-primary-foreground min-w-5 rounded-full px-1.5 text-center text-xs leading-5 font-bold tabular-nums"
                  >
                    {count}
                  </span>
                )}
                <ChevronRight
                  className="text-muted-foreground size-4 shrink-0"
                  aria-hidden="true"
                />
              </Button>
              <Link href={SETTINGS_HREF[view]} className={actionRow} onClick={() => setOpen(false)}>
                <Settings className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 text-left">{t("settings")}</span>
                <ChevronRight
                  className="text-muted-foreground size-4 shrink-0"
                  aria-hidden="true"
                />
              </Link>
            </div>
            <div className="border-border/60 border-t pt-1">
              <Button
                variant="ghost"
                className={cn(actionRow, "justify-start font-medium aria-disabled:opacity-50")}
                focusableWhenDisabled
                disabled={signOutStatus === "signingOut"}
                aria-busy={signOutStatus === "signingOut"}
                onClick={() => void handleSignOut()}
              >
                <LogOut className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 text-left">
                  {signOutStatus === "signingOut" ? tAccount("signingOut") : tAccount("signOut")}
                </span>
              </Button>
              <p
                aria-live="polite"
                className={cn(
                  "text-destructive px-2.5 text-sm",
                  signOutStatus === "failed" ? "pt-1 pb-0.5" : "sr-only",
                )}
              >
                {signOutStatus === "failed" ? tAccount("signOutFailed") : ""}
              </p>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
