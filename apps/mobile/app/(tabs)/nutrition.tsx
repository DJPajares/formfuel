import {
  type FoodEntryRecord,
  type FoodInput,
  type NutritionMacros,
  previousLocalDate,
} from "@formfuel/shared";
import Plus from "lucide-react-native/icons/plus";
import Star from "lucide-react-native/icons/star";
import { type ReactNode, useEffect, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useTranslations } from "use-intl";
import { RAIL_WIDTH } from "../../components/breakpoints";
import { Button } from "../../components/button";
import { useColors } from "../../components/colors";
import { CheckInCard } from "../../components/nutrition/check-in-card";
import { DaySummary } from "../../components/nutrition/day-summary";
import { DayTypeCard } from "../../components/nutrition/day-type-card";
import { EntryForm } from "../../components/nutrition/entry-form";
import { Favorites, SaveFavorite } from "../../components/nutrition/favorites";
import { FoodList } from "../../components/nutrition/food-list";
import { LogMeal } from "../../components/nutrition/log-meal";
import { useFoodWords } from "../../components/nutrition/words";
import { TabHeading } from "../../components/tab-heading";
import { Screen } from "../../components/screen";
import { Sheet } from "../../components/sheet";
import { isSolo, useAccount } from "../../lib/account";
import {
  addFood,
  changeFood,
  copyFood,
  logFavorite,
  removeRecord,
  restoreRecord,
  saveFavorite,
  useEntries,
  useFavorites,
  useFreshFood,
  useNutritionDay,
  useQuickAdds,
} from "../../lib/food";
import { useToday } from "../../lib/use-today";

type Open =
  | { kind: "log" }
  | { kind: "edit"; entry: FoodEntryRecord }
  | { kind: "favorites" }
  | { kind: "save"; entries: readonly NutritionMacros[]; name: string };

/** What was just done, with a way back where there is one. */
type Notice = { text: string; undo?: () => void };
const NOTICE_MS = 8_000;

/** Today's target, what is left of it, and the food log (PRD §12). */
export default function NutritionScreen() {
  const t = useTranslations("Nutrition");
  const tStates = useTranslations("States");
  const colors = useColors();
  const { width } = useWindowDimensions();
  const today = useToday();
  const { account, me, inbox } = useAccount();
  const clientId = account.id;
  const day = useNutritionDay(clientId, today);
  const { level } = day;
  const words = useFoodWords(level);
  const fresh = useFreshFood(clientId, today);
  const entries = useEntries(clientId, today);
  const yesterday = useEntries(clientId, previousLocalDate(today));
  const favorites = useFavorites(clientId);
  const quickAdds = useQuickAdds(clientId, today, day.picks, t("handsMealName"));
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const close = () => setOpen(null);

  useEffect(() => {
    if (!notice) return;
    AccessibilityInfo.announceForAccessibility(notice.text);
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  /** Says what was logged, with an undo: a one-tap add is easy to make by mistake. */
  const logged = (entry: FoodEntryRecord) => {
    close();
    setNotice({
      text: t("announceAdded", { name: entry.name ?? t("unnamedEntry") }),
      undo: () => {
        removeRecord(clientId, "foodEntry", entry);
        setNotice({ text: t("announceUndone") });
      },
    });
  };
  const log = (input: FoodInput) => logged(addFood(clientId, today, input));
  const remove = (entry: FoodEntryRecord) => {
    close();
    removeRecord(clientId, "foodEntry", entry);
    setNotice({
      text: t("announceDeleted", { name: entry.name ?? t("unnamedEntry") }),
      undo: () => {
        restoreRecord(clientId, "foodEntry", entry);
        setNotice({ text: t("announceRestored") });
      },
    });
  };

  async function refresh() {
    setRefreshing(true);
    await Promise.all([day.refresh(), fresh.refresh(), inbox.refresh()]);
    setRefreshing(false);
  }

  const checkInOnly = level === "check_in";
  const summary =
    day.loaded || day.failed ? (
      <DaySummary
        heading={
          day.target
            ? t("caloriesHeading", { dayType: t(`dayType_${day.dayType}`) })
            : t("eatenToday")
        }
        level={level}
        entries={entries}
        target={day.target}
      />
    ) : (
      <ActivityIndicator
        accessibilityLabel={tStates("loading")}
        className="py-12"
        size="large"
        color={colors.primary}
      />
    );
  const dayType = day.loaded && (
    <DayTypeCard day={day} solo={me.data !== undefined && isSolo(me.data)} />
  );
  const list = (
    <FoodList
      clientId={clientId}
      level={level}
      entries={entries}
      quickAdds={quickAdds}
      yesterday={fresh.checked ? yesterday : []}
      onQuickAdd={log}
      onEdit={(entry) => setOpen({ kind: "edit", entry })}
      onCopy={() => {
        copyFood(clientId, yesterday, today);
        setNotice({ text: t("announceCopied", { count: yesterday.length }) });
      }}
      onSaveDay={() => setOpen({ kind: "save", entries, name: "" })}
    />
  );

  return (
    <>
      <Screen
        inTabs
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        footer={
          !checkInOnly && (
            <>
              {notice && <NoticeBar notice={notice} undoLabel={t("undo")} />}
              <View className="flex-row gap-2">
                <Button
                  large
                  variant="outline"
                  icon={Star}
                  label={t("favorites")}
                  onPress={() => setOpen({ kind: "favorites" })}
                />
                <Button
                  large
                  icon={Plus}
                  label={t("logMeal")}
                  onPress={() => setOpen({ kind: "log" })}
                />
              </View>
            </>
          )
        }
      >
        <TabHeading>
          <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
            {t("title")}
          </Text>
        </TabHeading>
        {day.failed && (
          <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
            {day.loaded ? tStates("savedCopy") : t("loadFailedTitle")}
          </Text>
        )}
        {checkInOnly ? (
          <CheckInCard clientId={clientId} today={today} />
        ) : width >= RAIL_WIDTH ? (
          <View className="flex-row items-start gap-6">
            <View className="flex-1 gap-4">
              {summary}
              {dayType}
            </View>
            <View className="flex-1">{list}</View>
          </View>
        ) : (
          <>
            {summary}
            {list}
            {dayType}
          </>
        )}
      </Screen>
      {open?.kind === "log" && (
        <FoodSheet title={t("logMealTitle")} description={t("logMealDescription")} onClose={close}>
          <LogMeal level={level} onLog={log} />
        </FoodSheet>
      )}
      {open?.kind === "edit" && (
        <FoodSheet
          title={t("editEntryTitle")}
          description={t("entryFormDescription")}
          onClose={close}
        >
          <EntryForm
            entry={open.entry}
            level={level}
            onSave={(input) => {
              close();
              changeFood(clientId, open.entry, input);
              setNotice({ text: t("announceSaved") });
            }}
            onDelete={() => remove(open.entry)}
            onSaveFavorite={() =>
              setOpen({ kind: "save", entries: [open.entry], name: open.entry.name ?? "" })
            }
          />
        </FoodSheet>
      )}
      {open?.kind === "favorites" && (
        <FoodSheet
          title={t("favoritesTitle")}
          description={t(favorites.length > 0 ? "favoritesDescription" : "favoritesEmpty")}
          onClose={close}
        >
          <Favorites
            level={level}
            favorites={favorites}
            onAdd={(favorite) => logged(logFavorite(clientId, favorite, today))}
            onDelete={(favorite) => {
              close();
              removeRecord(clientId, "favoriteMeal", favorite);
              setNotice({
                text: t("announceFavoriteDeleted", { name: favorite.name }),
                undo: () => {
                  restoreRecord(clientId, "favoriteMeal", favorite);
                  setNotice({ text: t("announceRestored") });
                },
              });
            }}
          />
        </FoodSheet>
      )}
      {open?.kind === "save" && (
        <FoodSheet
          title={t("favoriteTitle")}
          description={t("favoriteDescription", {
            count: open.entries.length,
            kcal: words.kcal(open.entries.reduce((sum, entry) => sum + entry.kcal, 0)),
          })}
          onClose={close}
        >
          <SaveFavorite
            entries={open.entries}
            name={open.name}
            onSave={(name) => {
              close();
              saveFavorite(clientId, name, open.entries);
              setNotice({ text: t("announceFavoriteSaved", { name }) });
            }}
          />
        </FoodSheet>
      )}
    </>
  );
}

function FoodSheet({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("Nutrition");
  return (
    <Sheet title={title} description={description} closeLabel={t("close")} onClose={onClose}>
      {children}
    </Sheet>
  );
}

function NoticeBar({ notice, undoLabel }: { notice: Notice; undoLabel: string }) {
  return (
    <View className="min-h-12 flex-row items-center gap-3">
      <Text className="flex-1 text-base text-foreground">{notice.text}</Text>
      {notice.undo && (
        <View className="flex-row">
          <Button variant="secondary" label={undoLabel} onPress={notice.undo} />
        </View>
      )}
    </View>
  );
}
