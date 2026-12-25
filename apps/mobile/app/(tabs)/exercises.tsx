import { type ExerciseOption, searchExercises } from "@formfuel/shared";
import { useFocusEffect } from "expo-router";
import Plus from "lucide-react-native/icons/plus";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import { useCallback, useMemo, useState } from "react";
import {
  AccessibilityInfo,
  FlatList,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import { Press } from "../../components/press";
import { RAIL_WIDTH } from "../../components/breakpoints";
import { Button, IconButton } from "../../components/button";
import { LoadState } from "../../components/calendar/load-state";
import { Choices } from "../../components/choices";
import { ExerciseFilterFields, NO_FILTERS } from "../../components/editor/exercise-filters";
import { ExerciseForm } from "../../components/editor/exercise-form";
import { useExerciseWords } from "../../components/editor/words";
import { DemoTag } from "../../components/exercise-demo";
import { ExerciseDetails } from "../../components/exercise-details";
import { INPUT } from "../../components/field";
import { MuscleFigure } from "../../components/muscle-figure";
import { NoticeBar } from "../../components/notice-bar";
import { Dock, Frame } from "../../components/screen";
import { Sheet, SheetBody } from "../../components/sheet";
import { SpokenText } from "../../components/spoken-text";
import { TabHeading } from "../../components/tab-heading";
import { useLibrary } from "../../lib/exercises";
import { useScrollbar } from "../../lib/use-scrollbar";

type Open =
  | { sheet: "filters" }
  | { sheet: "details"; exercise: ExerciseOption }
  | { sheet: "form"; exercise: ExerciseOption | null };

/** Every exercise the coach can plan, and their own to add and change (PRD §7.1). */
export default function ExercisesScreen() {
  const t = useTranslations("Exercises");
  const tEditor = useTranslations("Editor");
  const words = useExerciseWords();
  const rail = useWindowDimensions().width >= RAIL_WIDTH;
  const insets = useSafeAreaInsets();
  const bar = useScrollbar();
  const columns = rail ? 2 : 1;
  const library = useLibrary();
  const { data, refresh, renew } = library;
  const exercises = data?.exercises;
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"all" | "own">("all");
  const [by, setBy] = useState(NO_FILTERS);
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Also on coming back from the plan editor, which can add some.
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const own = exercises?.filter((exercise) => exercise.isCustom) ?? [];
  const filters = Object.values(by).filter(Boolean).length;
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

  const top = (
    <View className="gap-3 pb-3">
      <TabHeading>
        <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
          {t("title")}
        </Text>
        {exercises && (
          <Text className="text-base text-muted-foreground">
            {t("summary", { total: exercises.length, own: own.length })}
          </Text>
        )}
      </TabHeading>
      {!exercises && <LoadState answer={library} error={t("loadFailed")} />}
      {exercises && (
        <View className="gap-4">
          <View className="flex-row items-center gap-1">
            <TextInput
              accessibilityLabel={tEditor("search")}
              placeholder={t("searchPlaceholder")}
              value={query}
              autoCorrect={false}
              returnKeyType="search"
              onChangeText={setQuery}
              className={`${INPUT} min-w-0 flex-1`}
            />
            <IconButton
              icon={SlidersHorizontal}
              variant={filters > 0 ? "secondary" : "ghost"}
              label={tEditor("filters", { count: filters })}
              onPress={() => setOpen({ sheet: "filters" })}
            />
          </View>
          <Choices
            label={t("scope")}
            options={[
              { value: "all", label: t("scopeAll") },
              { value: "own", label: t("scopeOwn", { count: own.length }) },
            ]}
            value={scope}
            onChange={setScope}
          />
          {(query.trim() !== "" || filters > 0) && (
            <View className="min-h-12 flex-row items-center justify-between gap-2">
              <SpokenText className="shrink text-sm text-muted-foreground">
                {tEditor("matches", { count: shown.length })}
              </SpokenText>
              <Button fit variant="ghost" label={tEditor("clearFilters")} onPress={clear} />
            </View>
          )}
          {scope === "own" && own.length === 0 && (
            <Text className="text-base text-muted-foreground">{t("ownEmpty")}</Text>
          )}
        </View>
      )}
    </View>
  );

  return (
    <>
      <Frame inTabs>
        <FlatList
          {...bar}
          // The number of columns can't change in a list that is already shown.
          key={columns}
          className="flex-1"
          contentContainerClassName="w-full max-w-5xl self-center px-4 pt-4 pb-8 md:px-8"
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
              half={columns > 1}
              onPress={() => {
                setNotice(null);
                setOpen({ sheet: "details", exercise: item });
              }}
            />
          )}
        />
        {exercises && (
          <Dock bottom={rail ? insets.bottom : 0}>
            {notice && <NoticeBar notice={{ text: notice }} onDismiss={() => setNotice(null)} />}
            <View className="flex-row">
              <Button
                large
                icon={Plus}
                label={t("new")}
                onPress={() => {
                  setNotice(null);
                  setOpen({ sheet: "form", exercise: null });
                }}
              />
            </View>
          </Dock>
        )}
      </Frame>
      {open?.sheet === "filters" && (
        <Sheet
          title={tEditor("filters", { count: 0 })}
          closeLabel={t("close")}
          onClose={() => setOpen(null)}
        >
          <SheetBody>
            <ExerciseFilterFields value={by} onChange={setBy} />
          </SheetBody>
          <View className="flex-row gap-3">
            <Button
              variant="outline"
              label={tEditor("clearFilters")}
              disabled={filters === 0}
              onPress={() => setBy(NO_FILTERS)}
            />
            <Button label={t("showCount", { count: shown.length })} onPress={() => setOpen(null)} />
          </View>
        </Sheet>
      )}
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

function ExerciseCard({
  exercise,
  half,
  onPress,
}: {
  exercise: ExerciseOption;
  /** One of two in a row. */
  half: boolean;
  onPress: () => void;
}) {
  const t = useTranslations("Exercises");
  const words = useExerciseWords();
  return (
    <View className={half ? "w-1/2 p-1.5" : "pb-2.5"}>
      <Press
        accessibilityRole="button"
        onPress={onPress}
        className="min-h-20 flex-row items-center gap-3 rounded-2xl border border-border bg-card p-3 active:opacity-80"
      >
        <View className="h-15 w-20 overflow-hidden rounded-xl bg-background">
          <MuscleFigure primary={exercise.primaryMuscles} secondary={exercise.secondaryMuscles} />
        </View>
        <View className="flex-1 gap-0.5">
          <Text className="text-base font-semibold text-card-foreground">{exercise.name}</Text>
          <Text className="text-sm text-muted-foreground">
            {[words.category(exercise.category), words.equipment(exercise.equipment)].join(" · ")}
          </Text>
          <Text numberOfLines={1} className="text-sm text-primary">
            {words.muscles(exercise.primaryMuscles)}
          </Text>
          <DemoTag exercise={exercise} />
        </View>
        {exercise.isCustom && (
          <Text className="text-sm font-medium text-muted-foreground">{t("yours")}</Text>
        )}
      </Press>
    </View>
  );
}
