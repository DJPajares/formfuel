"use client";

import { Bell, Moon, Settings, Sun, UserRound } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { type Inbox, InboxPanel } from "@/components/inbox";
import { type Me, type View, VIEW_HOME, viewsFor } from "@/components/me-provider";
import { initialsOf } from "@/components/profile-card";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { setThemePref, useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const SETTINGS_HREF: Record<View, string> = { client: "/settings", coach: "/coach/settings" };
const VIEWS: View[] = ["client", "coach"];

function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = initialsOf(name);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "bg-primary/15 text-primary flex shrink-0 items-center justify-center rounded-full font-semibold",
        className,
      )}
    >
      {initials || <UserRound className="size-1/2" />}
    </span>
  );
}

/**
 * The account popover: the user's name, the coach/client switch (for users with both), a one-tap
 * dark/light switch and Settings. `placement` is where its avatar button sits: the phone header,
 * or the foot of the tablet rail and desktop sidebar.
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
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<"menu" | "inbox">("menu");
  const backToMenu = useRef(false);
  const count = inbox.unreadTotal;
  const views = viewsFor(me);
  const canSwitch = views.length > 1;
  const name = me.displayName.trim();
  const viewName = tNav(view === "coach" ? "coachLabel" : "clientLabel");
  const nextTheme = theme === "dark" ? "light" : "dark";

  const tile =
    "bg-surface-raised hover:bg-surface-raised/70 focus-visible:ring-ring flex h-16 flex-col items-center justify-center gap-1.5 rounded-2xl text-sm font-medium outline-none focus-visible:ring-3";

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Each opening starts on the menu, with the latest count.
        if (next) {
          setPanel("menu");
          void inbox.reload();
        }
      }}
    >
      <PopoverTrigger
        aria-label={t("open", { name: name || t("you"), view: viewName, count })}
        className={cn(
          "hover:bg-surface-raised focus-visible:ring-ring data-popup-open:bg-surface-raised flex items-center rounded-full outline-none focus-visible:ring-3",
          placement === "header"
            ? "size-11 justify-center"
            : "min-h-12 w-full justify-center gap-3 rounded-xl p-1.5 text-left lg:justify-start lg:px-2",
        )}
      >
        <span className="relative">
          <Avatar name={name} className="size-9 text-sm" />
          {count > 0 && (
            <span
              aria-hidden="true"
              className="bg-primary ring-background absolute -top-0.5 -right-0.5 size-3 rounded-full ring-2"
            />
          )}
        </span>
        {placement === "sidebar" && (
          <span className="hidden min-w-0 flex-col lg:flex">
            <span className="truncate text-sm font-semibold">{name || t("you")}</span>
            <span className="text-muted-foreground text-xs">{viewName}</span>
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        side={placement === "header" ? "bottom" : "inline-end"}
        align="end"
        sideOffset={8}
        className="bg-card w-72 gap-3 rounded-3xl p-2 shadow-xl"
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
            <div className="flex items-center gap-3 px-2 pt-2">
              <Avatar name={name} className="size-11 text-base" />
              <PopoverTitle className="min-w-0 truncate text-base font-semibold">
                {name || t("you")}
              </PopoverTitle>
            </div>
            {canSwitch && (
              <nav
                aria-label={t("viewLabel")}
                className="bg-surface-raised grid h-13 w-full grid-cols-2 gap-1 rounded-full p-1"
              >
                {VIEWS.map((option) => (
                  <Link
                    key={option}
                    href={VIEW_HOME[option]}
                    aria-current={option === view ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className="text-muted-foreground aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground hover:text-foreground focus-visible:ring-ring flex items-center justify-center rounded-full text-sm font-semibold transition-colors outline-none focus-visible:ring-3"
                  >
                    {tNav(option === "coach" ? "coachLabel" : "clientLabel")}
                  </Link>
                ))}
              </nav>
            )}
            <div className="grid grid-cols-3 gap-1.5 px-1 pb-1">
              <Button
                variant="secondary"
                className={cn(tile, "relative")}
                aria-label={t("inboxTile", { count })}
                ref={(element) => {
                  // Coming back from the inbox, focus returns to the tile that opened it.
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
                <Bell className="size-5" aria-hidden="true" />
                {t("inbox")}
                {count > 0 && (
                  <span
                    aria-hidden="true"
                    className="bg-primary text-primary-foreground absolute top-2 right-3 min-w-5 rounded-full px-1.5 text-xs leading-5 font-bold tabular-nums"
                  >
                    {count}
                  </span>
                )}
              </Button>
              <Button
                variant="secondary"
                className={tile}
                aria-label={t("themeTile", { current: theme })}
                onClick={() => setThemePref(nextTheme)}
              >
                {theme === "dark" ? (
                  <Moon className="size-5" aria-hidden="true" />
                ) : (
                  <Sun className="size-5" aria-hidden="true" />
                )}
                {t(theme)}
              </Button>
              <Link href={SETTINGS_HREF[view]} className={tile} onClick={() => setOpen(false)}>
                <Settings className="size-5" aria-hidden="true" />
                {t("settings")}
              </Link>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
