import {
  type FoodEntryRecord,
  type NutritionLevel,
  type QuickAdd,
  sumMacros,
} from "@formfuel/shared";
import Copy from "lucide-react-native/icons/copy";
import Plus from "lucide-react-native/icons/plus";
import Star from "lucide-react-native/icons/star";
import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import { Button } from "../button";
import { useColors } from "../colors";
import { GroupLabel } from "../page-title";
import { SUMMARY_CARD } from "../summary";
import { SyncLine } from "./sync-line";
import { useFoodWords } from "./words";

const SOURCE = { usual: "usualMeta", pick: "pickMeta" } as const;

/** One-tap adds and what was logged today (PRD §12). Tap an entry to change or delete it. */
export function FoodList({
  clientId,
  level,
  entries,
  quickAdds,
  yesterday,
  onQuickAdd,
  onEdit,
  onCopy,
  onSaveDay,
  onLog,
  onFavorites,
}: {
  clientId: string;
  level: NutritionLevel;
  entries: readonly FoodEntryRecord[];
  quickAdds: readonly QuickAdd[];
  /** Yesterday's entries, while they can be copied. */
  yesterday: readonly FoodEntryRecord[];
  onQuickAdd: (meal: QuickAdd) => void;
  onEdit: (entry: FoodEntryRecord) => void;
  onCopy: () => void;
  onSaveDay: () => void;
  /** Undefined where the page has a button of its own for it. */
  onLog?: () => void;
  onFavorites: () => void;
}) {
  const t = useTranslations("Nutrition");
  const colors = useColors();
  const words = useFoodWords(level);
  const kcal = (value: number) => (level === "portions" ? null : words.kcal(value));
  const hasQuickAdds = quickAdds.length > 0;
  // Beside whichever heading comes first.
  const actions = (
    <View className="flex-row items-center gap-2">
      <Button fit variant="secondary" icon={Star} label={t("favorites")} onPress={onFavorites} />
      {onLog && <Button fit icon={Plus} label={t("logMeal")} onPress={onLog} />}
    </View>
  );
  return (
    <View className="gap-6">
      {hasQuickAdds && (
        <View className="gap-2">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <GroupLabel>{t("tapToAdd")}</GroupLabel>
            {actions}
          </View>
          {quickAdds.map((meal) => (
            <MealRow
              key={meal.key}
              place="page"
              label={t("addQuick", { name: meal.name })}
              name={meal.name}
              detail={
                level === "portions"
                  ? t(SOURCE[meal.source])
                  : t("quickMeta", { source: t(SOURCE[meal.source]), kcal: words.kcal(meal.kcal) })
              }
              onPress={() => onQuickAdd(meal)}
              end={
                <View className="-mr-2 size-11 items-center justify-center rounded-full bg-surface-raised">
                  <Plus size={20} color={colors.foreground} />
                </View>
              }
            />
          ))}
        </View>
      )}
      <View className="gap-2">
        <View className="min-h-11 flex-row flex-wrap items-center justify-between gap-2">
          <GroupLabel>{t("eatenToday")}</GroupLabel>
          <SyncLine short clientId={clientId} />
          {!hasQuickAdds && actions}
        </View>
        {entries.length === 0 ? (
          <View className={`items-center gap-2 py-8 ${SUMMARY_CARD}`}>
            <Text className="text-center text-lg font-semibold text-card-foreground">
              {t("noEntriesTitle")}
            </Text>
            <Text className="text-center text-sm text-muted-foreground">{t("noEntriesBody")}</Text>
            {yesterday.length > 0 && (
              <>
                <View className="mt-2 flex-row">
                  <Button
                    fit
                    variant="secondary"
                    icon={Copy}
                    label={t("copyYesterday")}
                    onPress={onCopy}
                  />
                </View>
                <Text className="text-center text-sm text-muted-foreground">
                  {t("copyYesterdayHint", {
                    count: yesterday.length,
                    kcal: kcal(sumMacros(yesterday).kcal) ?? words.macros(sumMacros(yesterday)),
                  })}
                </Text>
              </>
            )}
          </View>
        ) : (
          <>
            <View className="overflow-hidden rounded-4xl bg-card">
              {entries.map((entry, i) => {
                const name = entry.name ?? t("unnamedEntry");
                return (
                  <MealRow
                    key={entry.id}
                    place={i === 0 ? "first" : "next"}
                    label={t("editEntryLabel", {
                      name,
                      kcal: kcal(entry.kcal) ?? words.macros(entry),
                    })}
                    name={name}
                    detail={words.macros(entry)}
                    onPress={() => onEdit(entry)}
                    end={
                      level !== "portions" && (
                        <Text
                          style={{ fontVariant: ["tabular-nums"] }}
                          className="text-base font-semibold text-card-foreground"
                        >
                          {words.kcal(entry.kcal)}
                        </Text>
                      )
                    }
                  />
                );
              })}
            </View>
            <View className="flex-row">
              <Button
                fit
                variant="ghost"
                icon={Star}
                label={t("saveDayAsFavorite")}
                onPress={onSaveDay}
              />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

/** A filled block of its own, on a page or in a sheet, or one of the rows of a single card. */
const PLACE = {
  page: "rounded-[20px] bg-card",
  sheet: "flex-1 rounded-[20px] bg-surface",
  first: "",
  next: "border-t border-border",
};

/** One meal or food to tap. */
export function MealRow({
  label,
  name,
  detail,
  end,
  selected,
  place,
  onPress,
}: {
  label: string;
  name: string;
  detail: string;
  end: ReactNode;
  selected?: boolean;
  place: keyof typeof PLACE;
  onPress: () => void;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      className={`min-h-15 flex-row items-center gap-3 px-4.5 py-2 active:opacity-80 ${PLACE[place]} ${
        selected ? "bg-primary/15" : ""
      }`}
    >
      <View className="flex-1">
        <Text numberOfLines={2} className="text-base font-medium text-foreground">
          {name}
        </Text>
        <Text className="text-sm text-muted-foreground">{detail}</Text>
      </View>
      {end}
    </Press>
  );
}
