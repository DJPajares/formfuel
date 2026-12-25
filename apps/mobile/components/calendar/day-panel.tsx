import type { ScheduledEntry } from "@formfuel/shared";
import Plus from "lucide-react-native/icons/plus";
import type { ComponentProps } from "react";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import { useColors } from "../colors";
import { Press } from "../press";
import { SpokenText } from "../spoken-text";
import { Text } from "../text";
import { EntryRow } from "./entry-row";
import { LoadState } from "./load-state";
import { useShortDate } from "./words";

/** The chosen day under or beside the month: its workouts, and adding one from today on. */
export function DayPanel({
  date,
  today,
  entries,
  answer,
  empty,
  onOpen,
  onAdd,
}: {
  date: string;
  today: string;
  /** Left out while they aren't known. */
  entries?: readonly ScheduledEntry[];
  answer: ComponentProps<typeof LoadState>["answer"];
  /** What a day with nothing on it says. */
  empty: string;
  onOpen: (entry: ScheduledEntry) => void;
  onAdd?: () => void;
}) {
  const t = useTranslations("Schedule");
  const tCalendar = useTranslations("Calendar");
  const colors = useColors();
  const shortDate = useShortDate();
  return (
    <View className="gap-2.5 rounded-2xl border border-border bg-card p-3 md:p-4 xl:w-80">
      <View className="flex-row items-baseline gap-2">
        <SpokenText
          accessibilityRole="header"
          accessibilityLabel={
            date === today ? tCalendar("todayHeading", { date: shortDate(date) }) : undefined
          }
          className="text-lg font-bold text-card-foreground"
        >
          {shortDate(date)}
        </SpokenText>
        {date === today && (
          <Text accessible={false} aria-hidden className="text-sm font-semibold text-primary">
            {t("status_today")}
          </Text>
        )}
      </View>
      {!entries ? (
        <LoadState answer={answer} error={tCalendar("loadFailed")} />
      ) : (
        <>
          {entries.length === 0 && (
            <Text className="text-base text-muted-foreground md:text-sm">{empty}</Text>
          )}
          {entries.map((entry) => (
            <EntryRow key={entry.id} entry={entry} today={today} onPress={() => onOpen(entry)} />
          ))}
          {/* Past days are history: sessions go on today or later. */}
          {onAdd && date >= today && (
            <Press
              accessibilityRole="button"
              onPress={onAdd}
              className="h-12 flex-row items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-background active:opacity-80 dark:border-input dark:bg-input/30"
            >
              <Plus size={16} color={colors.foreground} />
              <Text className="text-base font-semibold text-foreground md:text-sm">
                {tCalendar("addSession")}
              </Text>
            </Press>
          )}
        </>
      )}
    </View>
  );
}
