"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { SectionHeading } from "@/components/section-heading";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { setThemePref, THEME_PREFS, type ThemePref, useTheme } from "@/lib/theme";

/** Auto, Dark or Light for this device, on Profile and Settings (PRD §4.1). */
export function ThemeSection() {
  const t = useTranslations("ThemeSection");
  const id = useId();
  const { pref } = useTheme();

  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-2.5">
      <SectionHeading id={`${id}-heading`}>{t("title")}</SectionHeading>
      <div className="bg-card flex flex-col gap-3.5 rounded-2xl border p-4 md:p-5">
        <ToggleGroup
          aria-labelledby={`${id}-heading`}
          aria-describedby={`${id}-hint`}
          value={[pref]}
          onValueChange={(value) => {
            const next = value[0] as ThemePref | undefined;
            if (next) setThemePref(next);
          }}
          className="bg-background grid h-13 w-full grid-cols-3 gap-1 rounded-full border p-1"
        >
          {THEME_PREFS.map((option) => (
            <ToggleGroupItem
              key={option}
              value={option}
              className="text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:text-foreground h-full rounded-full text-base font-semibold transition-colors lg:h-full"
            >
              {t(option)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p id={`${id}-hint`} className="text-muted-foreground text-base md:text-sm">
          {t("hint")}
        </p>
      </div>
    </section>
  );
}
