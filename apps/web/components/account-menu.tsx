"use client";

import { Moon, Settings, Sun, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { type Me, type View, VIEW_HOME, viewsFor } from "@/components/me-provider";
import { initialsOf } from "@/components/profile-card";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { setThemePref, useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const SETTINGS_HREF: Record<View, string> = { client: "/profile", coach: "/coach/settings" };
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
}: {
  me: Me;
  view: View;
  placement: "header" | "sidebar";
}) {
  const t = useTranslations("AccountMenu");
  const tNav = useTranslations("Nav");
  const router = useRouter();
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  const views = viewsFor(me);
  const canSwitch = views.length > 1;
  const name = me.displayName.trim();
  const viewName = tNav(view === "coach" ? "coachLabel" : "clientLabel");
  const nextTheme = theme === "dark" ? "light" : "dark";

  function switchTo(next: View) {
    if (next === view) return;
    setOpen(false);
    router.push(VIEW_HOME[next]);
  }

  const tile =
    "bg-surface-raised hover:bg-surface-raised/70 focus-visible:ring-ring flex h-16 flex-col items-center justify-center gap-1.5 rounded-2xl text-sm font-medium outline-none focus-visible:ring-3";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={t("open", { name: name || t("you"), view: viewName })}
        className={cn(
          "hover:bg-surface-raised focus-visible:ring-ring data-popup-open:bg-surface-raised flex items-center rounded-full outline-none focus-visible:ring-3",
          placement === "header"
            ? "size-11 justify-center"
            : "min-h-12 w-full justify-center gap-3 rounded-xl p-1.5 text-left lg:justify-start lg:px-2",
        )}
      >
        <Avatar name={name} className="size-9 text-sm" />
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
        <div className="flex items-center gap-3 px-2 pt-2">
          <Avatar name={name} className="size-11 text-base" />
          <PopoverTitle className="min-w-0 truncate text-base font-semibold">
            {name || t("you")}
          </PopoverTitle>
        </div>
        {canSwitch && (
          <ToggleGroup
            aria-label={t("viewLabel")}
            value={[view]}
            onValueChange={(value) => {
              const next = value[0] as View | undefined;
              if (next) switchTo(next);
            }}
            className="bg-surface-raised grid h-13 w-full grid-cols-2 gap-1 rounded-full p-1"
          >
            {VIEWS.map((option) => (
              <ToggleGroupItem
                key={option}
                value={option}
                className="text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:text-foreground h-full rounded-full text-sm font-semibold transition-colors lg:h-full"
              >
                {tNav(option === "coach" ? "coachLabel" : "clientLabel")}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
        <div className="grid grid-cols-2 gap-1.5 px-1 pb-1">
          <Button
            variant="secondary"
            className={cn(tile, "h-16")}
            aria-label={t(nextTheme === "light" ? "toLight" : "toDark")}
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
      </PopoverContent>
    </Popover>
  );
}
