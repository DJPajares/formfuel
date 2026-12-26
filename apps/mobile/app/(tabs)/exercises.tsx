import {
  EQUIPMENT,
  EQUIPMENT_FILTER_GROUPS,
  type EquipmentFilterGroup,
  EXERCISE_CATEGORIES,
  type ExerciseOption,
  isEquipmentFilterGroup,
  MUSCLE_GROUPS,
  searchExercises,
} from "@formfuel/shared";
import { useFocusEffect } from "expo-router";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Library from "lucide-react-native/icons/library";
import Plus from "lucide-react-native/icons/plus";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, FlatList, useWindowDimensions, View } from "react-native";
import { Text } from "../../components/text";
import { useTranslations } from "use-intl";
import { Press } from "../../components/press";
import { RAIL_WIDTH, SIDEBAR_WIDTH } from "../../components/breakpoints";
import { Button } from "../../components/button";
import { ChipRow } from "../../components/chip-row";
import { useColors } from "../../components/colors";
import { EmptyState } from "../../components/empty-state";
import { Pill } from "../../components/pill";
import { Popover } from "../../components/popover";
import { PageTitle } from "../../components/page-title";
import { SearchField } from "../../components/search-field";
import { LoadState } from "../../components/calendar/load-state";
import { NO_FILTERS } from "../../components/editor/exercise-filters";
import { ExerciseForm } from "../../components/editor/exercise-form";
import { useExerciseWords } from "../../components/editor/words";
import { DemoTag } from "../../components/exercise-demo";
import { ExerciseDetails } from "../../components/exercise-details";
import {
  FLOATING,
  FloatingLayer,
  MainAction,
  useFloatingAction,
} from "../../components/main-action";
import { MuscleFigure } from "../../components/muscle-figure";
import { NoticeBar } from "../../components/notice-bar";
import { Dock, Frame, PAGE } from "../../components/screen";
import { SpokenText } from "../../components/spoken-text";
import { useLibrary } from "../../lib/exercises";
import { usePageInsets } from "../../lib/page-insets";
import { useScrollbar } from "../../lib/use-scrollbar";

type Open =
  | { sheet: "details"; exercise: ExerciseOption }
  | { sheet: "form"; exercise: ExerciseOption | null };

type Filters = typeof NO_FILTERS;

/** Every exercise the coach can plan, and their own to add and change (PRD §7.1). */
export default function ExercisesScreen() {
  const t = useTranslations("Exercises");
  const tEditor = useTranslations("Editor");
  const words = useExerciseWords();
  const tGroup = useTranslations("MuscleGroups");
  const { width } = useWindowDimensions();
  const beside = width >= RAIL_WIDTH;
  const insets = usePageInsets();
  const bar = useScrollbar();
  const main = useFloatingAction();
  const columns = width >= SIDEBAR_WIDTH ? 3 : beside ? 2 : 1;
  // Turning the phone changes the columns, and with them the list starts over.
  const listed = useRef(columns);
  useLayoutEffect(() => {
    if (listed.current === columns) return;
    listed.current = columns;
    main.slot.watch.restart();
  }, [columns, main.slot]);
  const library = useLibrary();
  const { data, refresh, renew } = library;
  const exercises = data?.exercises;
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"all" | "own">("all");
  const [by, setBy] = useState(NO_FILTERS);
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const bottom = notice ? 0 : insets.bottom;
  const [refreshing, setRefreshing] = useState(false);
  // Also on coming back from the plan editor, which can add some.
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const own = exercises?.filter((exercise) => exercise.isCustom) ?? [];
  const filtered = query.trim() !== "" || Object.values(by).some(Boolean);
  const shown = useMemo(
    () =>
      searchExercises(
        exercises?.filter((exercise) => scope === "all" || exercise.isCustom) ?? [],
        query,
        words,
        by,
      ),
    [exercises, scope, query, words, by],
  );

  async function pull() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  function clear() {
    setQuery("");
    setScope("all");
    setBy(NO_FILTERS);
  }

  /** Closes the sheet, says what changed and shows the library as the server has it. */
  function done(text: string) {
    setOpen(null);
    setNotice(text);
    AccessibilityInfo.announceForAccessibility(text);
    void renew();
  }

  function create() {
    setNotice(null);
    setOpen({ sheet: "form", exercise: null });
  }

  const newButton = (
    <Button
      small
      fit={beside}
      icon={Plus}
      label={t("newExercise")}
      disabled={!exercises}
      onPress={create}
    />
  );
  const top = (
    <View ref={main.slot.watch.origin} collapsable={false} className="gap-5 pb-3">
      <PageTitle main title={t("title")} />
      <View className="rounded-4xl bg-card p-5 gap-4 md:flex-row md:items-center md:p-6">
        <View className="gap-1 md:flex-share">
          <Text
            accessibilityRole="header"
            className="text-lg font-semibold tracking-tight text-card-foreground"
          >
            {t("heroEyebrow")}
          </Text>
          {exercises && (
            <Text className="text-base text-muted-foreground md:text-sm">
              {t("heroSummary", {
                total: exercises.length,
                custom: own.length,
                library: exercises.length - own.length,
              })}
            </Text>
          )}
        </View>
        {exercises ? (
          <MainAction className="flex-row" icon={Plus} label={t("newExercise")} onPress={create}>
            {newButton}
          </MainAction>
        ) : (
          <View className="flex-row">{newButton}</View>
        )}
      </View>
      {!exercises && <LoadState answer={library} error={t("loadFailed")} />}
      {exercises && (
        <View className="gap-3">
          <View className="gap-2.5 lg:flex-row lg:items-center">
            <View className="flex-row lg:flex-share">
              <SearchField
                round
                label={tEditor("search")}
                placeholder={t("searchPlaceholder")}
                value={query}
                onChange={setQuery}
              />
            </View>
            <View className="gap-2.5 md:flex-row md:items-center">
              <ChipRow
                label={t("scope")}
                options={[
                  { value: "all", label: t("scopeAll", { count: exercises.length }) },
                  { value: "own", label: t("scopeCustom", { count: own.length }) },
                ]}
                value={scope}
                onChange={setScope}
              />
              <EquipmentMenu
                value={by.equipment}
                onChange={(equipment) => setBy({ ...by, equipment })}
              />
            </View>
          </View>
          <ChipRow<Filters["category"]>
            label={t("categoryFilterLabel")}
            options={[
              { value: null, label: t("allCategories") },
              ...EXERCISE_CATEGORIES.map((id) => ({ value: id, label: words.category(id) })),
            ]}
            value={by.category}
            onChange={(category) => setBy({ ...by, category })}
          />
          <ChipRow<Filters["group"]>
            soft
            label={t("muscleFilterLabel")}
            options={[
              { value: null, label: t("allMuscles") },
              ...MUSCLE_GROUPS.map((id) => ({ value: id, label: tGroup(id) })),
            ]}
            value={by.group}
            onChange={(group) => setBy({ ...by, group })}
          />
          {filtered && (
            <View className="min-h-11 flex-row items-center justify-between gap-2">
              <SpokenText className="shrink text-sm text-muted-foreground">
                {tEditor("matches", { count: shown.length })}
              </SpokenText>
              <Button
                small
                fit
                variant="ghost"
                icon={RotateCcw}
                label={t("resetFilters")}
                onPress={clear}
              />
            </View>
          )}
          {scope === "own" && own.length === 0 ? (
            <Text className="text-base text-muted-foreground">{t("ownEmpty")}</Text>
          ) : (
            shown.length === 0 && (
              <EmptyState icon={Library} title={t("emptyTitle")} body={t("emptyBody")} />
            )
          )}
        </View>
      )}
    </View>
  );

  return (
    <>
      <Frame>
        <FloatingLayer floating={main} bottom={bottom}>
          <FlatList
            {...bar}
            {...main.slot.watch.scroll}
            // The number of columns can't change in a list that is already shown.
            key={columns}
            className="flex-1"
            contentContainerClassName={PAGE}
            contentContainerStyle={{ paddingBottom: bottom + 32 + (main.action ? FLOATING : 0) }}
            data={shown}
            keyExtractor={(exercise) => exercise.id}
            numColumns={columns}
            // In line with what is above, around the gap between two cards.
            columnWrapperStyle={columns > 1 && { marginHorizontal: -6 }}
            initialNumToRender={8}
            windowSize={7}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            refreshing={refreshing}
            onRefresh={() => void pull()}
            ListHeaderComponent={top}
            renderItem={({ item }) => (
              <ExerciseCard
                exercise={item}
                columns={columns}
                onPress={() => {
                  setNotice(null);
                  setOpen({ sheet: "details", exercise: item });
                }}
              />
            )}
          />
        </FloatingLayer>
        {notice && (
          <Dock bottom={insets.bottom}>
            <NoticeBar notice={{ text: notice }} onDismiss={() => setNotice(null)} />
          </Dock>
        )}
      </Frame>
      {open?.sheet === "details" && (
        <ExerciseDetails
          exercise={open.exercise}
          onEdit={() => setOpen({ sheet: "form", exercise: open.exercise })}
          onDeleted={() => done(t("deleted", { name: open.exercise.name }))}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.sheet === "form" && (
        <ExerciseForm
          exercise={open.exercise}
          options={exercises ?? []}
          saveLabel={t(open.exercise ? "save" : "create")}
          onUse={open.exercise ? undefined : (exercise) => setOpen({ sheet: "details", exercise })}
          onSaved={({ name }) => done(t("saved", { name }))}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

const EQUIPMENT_GROUPS = Object.keys(EQUIPMENT_FILTER_GROUPS) as EquipmentFilterGroup[];

/** Which equipment to show, from a list that opens under it. */
function EquipmentMenu({
  value,
  onChange,
}: {
  value: Filters["equipment"];
  onChange: (value: Filters["equipment"]) => void;
}) {
  const t = useTranslations("Exercises");
  const tGroup = useTranslations("EquipmentGroups");
  const words = useExerciseWords();
  const colors = useColors();
  const nameOf = (id: Filters["equipment"]) =>
    id === null ? t("allEquipment") : isEquipmentFilterGroup(id) ? tGroup(id) : words.equipment(id);
  return (
    <Popover
      width={280}
      renderButton={(show, open) => (
        <Press
          accessibilityRole="button"
          accessibilityLabel={`${t("equipmentFilter")}: ${nameOf(value)}`}
          accessibilityState={{ expanded: open }}
          onPress={show}
          className="h-11 flex-row items-center justify-between gap-2 rounded-full border border-input bg-surface px-4 active:opacity-80 md:w-48"
        >
          <Text numberOfLines={1} className="shrink text-sm text-foreground">
            {nameOf(value)}
          </Text>
          <ChevronDown size={16} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
        </Press>
      )}
    >
      {(close) => (
        <View className="p-1.5">
          {[null, ...EQUIPMENT_GROUPS, ...EQUIPMENT].map((id) => (
            <Press
              key={id ?? ""}
              accessibilityRole="radio"
              accessibilityState={{ checked: id === value }}
              onPress={() => {
                close();
                onChange(id);
              }}
              className="min-h-12 flex-row items-center justify-between gap-3 rounded-xl px-3 active:bg-surface-raised"
            >
              <Text className="shrink text-base text-foreground">{nameOf(id)}</Text>
              {id === value && <Check size={16} color={colors.primary} />}
            </Press>
          ))}
        </View>
      )}
    </Popover>
  );
}

function ExerciseCard({
  exercise,
  columns,
  onPress,
}: {
  exercise: ExerciseOption;
  /** How many are in a row. */
  columns: number;
  onPress: () => void;
}) {
  const t = useTranslations("Exercises");
  const words = useExerciseWords();
  return (
    <View
      className={columns > 1 ? "p-1.5" : "pb-2.5"}
      style={{ width: `${Math.floor(10_000 / columns) / 100}%` }}
    >
      <Press
        accessibilityRole="button"
        onPress={onPress}
        className="grow flex-row items-start gap-3 rounded-4xl bg-card p-3 active:opacity-80 md:gap-4 md:p-4"
      >
        <View className="h-16 w-21 overflow-hidden rounded-xl bg-background">
          <MuscleFigure primary={exercise.primaryMuscles} secondary={exercise.secondaryMuscles} />
        </View>
        <View className="flex-1 gap-1.5">
          <View className="flex-row items-start justify-between gap-2">
            <Text className="shrink text-base font-semibold tracking-tight text-card-foreground">
              {exercise.name}
            </Text>
            {exercise.isCustom && <Pill small label={t("yours")} />}
          </View>
          <View className="flex-row flex-wrap items-center gap-x-2">
            <Text className="text-sm text-muted-foreground">
              {t("cardMeta", {
                category: words.category(exercise.category),
                equipment: words.equipment(exercise.equipment),
                cues: exercise.defaultCues.length,
              })}
            </Text>
            <DemoTag exercise={exercise} />
          </View>
          <View className="flex-row flex-wrap gap-1.5">
            {exercise.primaryMuscles.map((id) => (
              <Pill key={id} small label={words.muscle(id)} />
            ))}
            {exercise.secondaryMuscles.slice(0, 1).map((id) => (
              <Pill key={id} small tone="quiet" label={words.muscle(id)} />
            ))}
          </View>
        </View>
      </Press>
    </View>
  );
}
