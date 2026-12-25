import {
  type FoodEntryRecord,
  type NutritionLevel,
  type QuickAdd,
  sumMacros,
} from "@formfuel/shared";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Copy from "lucide-react-native/icons/copy";
import Plus from "lucide-react-native/icons/plus";
import Star from "lucide-react-native/icons/star";
import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import { Button } from "../button";
import { useColors } from "../colors";
import { SyncLine } from "./sync-line";
import { useFoodWords } from "./words";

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
}) {
  const t = useTranslations("Nutrition");
  const colors = useColors();
  const words = useFoodWords(level);
  const kcal = (value: number) => (level === "portions" ? null : words.kcal(value));
  return (
    <View className="gap-4">
      {quickAdds.length > 0 && (
        <View className="gap-2">
          <Heading>{t("tapToAdd")}</Heading>
          {quickAdds.map((meal) => (
            <MealRow
              key={meal.key}
              label={t("addQuick", { name: meal.name })}
              name={meal.name}
              detail={[
                t(meal.source === "usual" ? "usualMeta" : "pickMeta"),
                kcal(meal.kcal) ?? words.macros(meal),
              ].join(" · ")}
              onPress={() => onQuickAdd(meal)}
              end={<Plus size={22} color={colors.primary} />}
            />
          ))}
        </View>
      )}
      <View className="gap-2">
        <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
          <Heading>{t("foodSection")}</Heading>
          <SyncLine clientId={clientId} />
        </View>
        {entries.map((entry) => {
          const name = entry.name ?? t("unnamedEntry");
          return (
            <MealRow
              key={entry.id}
              label={t("editEntryLabel", { name, kcal: kcal(entry.kcal) ?? words.macros(entry) })}
              name={name}
              detail={words.macros(entry)}
              onPress={() => onEdit(entry)}
              end={
                <>
                  {level !== "portions" && (
                    <Text className="text-base font-semibold text-foreground">
                      {words.kcal(entry.kcal)}
                    </Text>
                  )}
                  <ChevronRight size={18} color={colors["muted-foreground"]} />
                </>
              }
            />
          );
        })}
        {entries.length === 0 ? (
          <View className="gap-3 rounded-2xl border border-dashed border-border p-5">
            <View className="gap-1">
              <Text className="text-center text-base font-semibold text-foreground">
                {t("noEntriesTitle")}
              </Text>
              <Text className="text-center text-sm text-muted-foreground">
                {t("noEntriesBody")}
              </Text>
            </View>
            {yesterday.length > 0 && (
              <View className="gap-2">
                <View className="flex-row">
                  <Button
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
              </View>
            )}
          </View>
        ) : (
          <View className="flex-row">
            <Button
              variant="ghost"
              icon={Star}
              label={t("saveDayAsFavorite")}
              onPress={onSaveDay}
            />
          </View>
        )}
      </View>
    </View>
  );
}

function Heading({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
      {children}
    </Text>
  );
}

export function MealRow({
  label,
  name,
  detail,
  end,
  selected,
  onPress,
}: {
  label: string;
  name: string;
  detail: string;
  end: ReactNode;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      className={`min-h-14 flex-1 flex-row items-center gap-3 rounded-2xl border px-4 py-2.5 active:opacity-80 ${
        selected ? "border-primary bg-primary/15" : "border-border bg-surface"
      }`}
    >
      <View className="flex-1">
        <Text numberOfLines={2} className="text-base font-semibold text-foreground">
          {name}
        </Text>
        <Text className="text-sm text-muted-foreground">{detail}</Text>
      </View>
      {end}
    </Press>
  );
}
