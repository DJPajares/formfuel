import {
  DEFAULT_SUPERSET_SETUP,
  EQUIPMENT,
  EQUIPMENT_FILTER_GROUPS,
  type EquipmentFilter,
  type EquipmentFilterGroup,
  EXERCISE_CATEGORIES,
  type ExerciseCategory,
  type ExerciseOption,
  isEquipmentFilterGroup,
  MUSCLE_GROUPS,
  type MuscleGroup,
  nameFromQuery,
  parseQuickAdd,
  type QuickAddInput,
  searchExercises,
  type SupersetSetup,
  WORKOUT_LIMITS,
} from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import Plus from "lucide-react-native/icons/plus";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import type { Library } from "../../lib/exercises";
import { Button, IconButton } from "../button";
import { Chips } from "../chips";
import { Choices } from "../choices";
import { useColors } from "../colors";
import { INPUT } from "../field";
import { Sheet } from "../sheet";
import { RestChoice } from "./exercise-sheet";
import { SchemeFields } from "./scheme-fields";
import { useExerciseWords, usePlanWords } from "./words";
import { SpokenText } from "../spoken-text";

export type PickMode = "single" | "superset";

type Row =
  | { key: string; kind: "heading"; text: string }
  | { key: string; kind: "exercise"; exercise: ExerciseOption }
  | { key: string; kind: "create" };

const EQUIPMENT_GROUPS = Object.keys(EQUIPMENT_FILTER_GROUPS) as EquipmentFilterGroup[];

/** Finds exercises and adds several at once, one by one or as a superset (PRD §6.1). */
export function ExercisePicker({
  library: { exercises, recentIds },
  room,
  initialMode,
  joining,
  onAdd,
  onAddSuperset,
  onCreate,
  onClose,
}: {
  library: Library;
  /** How many more exercises the workout can hold. */
  room: number;
  initialMode: PickMode;
  /** The superset they are added to, if any. */
  joining: { letter: string; count: number } | null;
  onAdd: (chosen: ExerciseOption[], typed: QuickAddInput) => void;
  onAddSuperset: (chosen: ExerciseOption[], setup: SupersetSetup) => void;
  onCreate: (name: string, typed: QuickAddInput) => void;
  onClose: () => void;
}) {
  const t = useTranslations("Editor");
  const tGroup = useTranslations("MuscleGroups");
  const tEquipmentGroup = useTranslations("EquipmentGroups");
  const words = useExerciseWords();
  const plan = usePlanWords();
  const [text, setText] = useState("");
  const [mode, setMode] = useState(initialMode);
  const [category, setCategory] = useState<ExerciseCategory | null>(null);
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [equipment, setEquipment] = useState<EquipmentFilter | null>(null);
  const [filtering, setFiltering] = useState(false);
  /** In the order picked, which is the order they are added in. */
  const [picked, setPicked] = useState<ExerciseOption[]>([]);
  const [setup, setSetup] = useState<SupersetSetup | null>(null);

  const canSuperset = joining === null && room >= 2;
  const superset = canSuperset && mode === "superset";
  const limit = superset
    ? Math.min(room, WORKOUT_LIMITS.superset)
    : joining
      ? Math.min(room, WORKOUT_LIMITS.superset - joining.count)
      : room;
  const full = picked.length >= limit;
  const typed = useMemo(() => parseQuickAdd(text), [text]);
  const typedSets = joining ? null : plan.typed(typed);
  const filters = (group ? 1 : 0) + (equipment ? 1 : 0);

  const rows = useMemo((): Row[] => {
    const list = (section: string, items: readonly ExerciseOption[]) =>
      items.map((exercise): Row => ({
        key: `${section}:${exercise.id}`,
        kind: "exercise",
        exercise,
      }));
    const found = searchExercises(exercises, typed.query, words, { category, group, equipment });
    if (typed.query || category || group || equipment) {
      return [
        { key: "found", kind: "heading", text: t("matches", { count: found.length }) },
        ...list("found", found),
        { key: "create", kind: "create" },
      ];
    }
    const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]));
    const recent = recentIds.flatMap((id) => byId.get(id) ?? []);
    return [
      { key: "create", kind: "create" },
      ...(recent.length > 0
        ? [{ key: "recent", kind: "heading", text: t("recent") } as const, ...list("r", recent)]
        : []),
      { key: "all", kind: "heading", text: t("allExercises") },
      ...list("all", found),
    ];
  }, [exercises, recentIds, typed.query, category, group, equipment, words, t]);

  function toggle(exercise: ExerciseOption) {
    setPicked((last) =>
      // By id: the library may have been loaded again since.
      last.some(({ id }) => id === exercise.id)
        ? last.filter(({ id }) => id !== exercise.id)
        : last.length < limit
          ? [...last, exercise]
          : last,
    );
  }

  const shownSetup: SupersetSetup = setup ?? {
    ...DEFAULT_SUPERSET_SETUP,
    ...(typed.sets !== null &&
      typed.repMin !== null &&
      typed.repMax !== null && { rounds: typed.sets, repMin: typed.repMin, repMax: typed.repMax }),
  };
  const missing = superset ? Math.max(0, 2 - picked.length) : 0;
  const hint = superset
    ? missing > 0
      ? t("supersetPick")
      : t("supersetShared")
    : joining
      ? t("joinHint", { letter: joining.letter })
      : full
        ? t("roomLeft", { count: room })
        : typedSets
          ? t("typedEach", { sets: typedSets })
          : t("pickHint");
  return (
    <Sheet
      tall
      title={joining ? t("supersetAdd", { letter: joining.letter }) : t("addExercises")}
      closeLabel={t("closePicker")}
      onClose={onClose}
    >
      {canSuperset && (
        <Choices
          label={t("pickMode")}
          options={[
            { value: "single", label: t("oneByOne") },
            { value: "superset", label: t("asSuperset") },
          ]}
          value={mode}
          onChange={(next) => {
            setMode(next);
            if (next === "superset") {
              setPicked((last) => last.slice(0, Math.min(room, WORKOUT_LIMITS.superset)));
            }
          }}
        />
      )}
      <View className="flex-row items-center gap-1">
        <TextInput
          accessibilityLabel={t("search")}
          placeholder={t("searchPlaceholder")}
          value={text}
          autoCorrect={false}
          returnKeyType="search"
          onChangeText={setText}
          className={`${INPUT} min-w-0 flex-1`}
        />
        <IconButton
          icon={SlidersHorizontal}
          variant={filtering || filters > 0 ? "secondary" : "ghost"}
          label={t("filters", { count: filters })}
          onPress={() => setFiltering(!filtering)}
        />
      </View>
      {filtering ? (
        <>
          <ScrollView
            className="flex-1"
            contentContainerClassName="gap-3"
            keyboardShouldPersistTaps="handled"
          >
            <Filter
              title={t("category")}
              all={t("any")}
              options={EXERCISE_CATEGORIES.map((value) => ({
                value,
                label: words.category(value),
              }))}
              value={category}
              onChange={setCategory}
            />
            <Filter
              title={t("muscleGroup")}
              all={t("any")}
              options={MUSCLE_GROUPS.map((value) => ({ value, label: tGroup(value) }))}
              value={group}
              onChange={setGroup}
            />
            <Filter
              title={t("equipment")}
              all={t("any")}
              options={[...EQUIPMENT_GROUPS, ...EQUIPMENT].map((value) => ({
                value,
                label: isEquipmentFilterGroup(value)
                  ? tEquipmentGroup(value)
                  : words.equipment(value),
              }))}
              value={equipment}
              onChange={setEquipment}
            />
          </ScrollView>
          <View className="flex-row gap-3">
            <Button
              variant="outline"
              label={t("clearFilters")}
              disabled={filters === 0 && category === null}
              onPress={() => {
                setCategory(null);
                setGroup(null);
                setEquipment(null);
              }}
            />
            <Button label={t("showExercises")} onPress={() => setFiltering(false)} />
          </View>
        </>
      ) : (
        <>
          <FlatList
            className="flex-1"
            data={rows}
            keyExtractor={(row) => row.key}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            initialNumToRender={12}
            extraData={picked}
            renderItem={({ item: row }) =>
              row.kind === "heading" ? (
                <Text
                  accessibilityRole="header"
                  className="pt-3 pb-1 text-sm font-semibold text-muted-foreground"
                >
                  {row.text}
                </Text>
              ) : row.kind === "create" ? (
                <CreateRow
                  name={nameFromQuery(typed.query)}
                  onPress={() => onCreate(nameFromQuery(typed.query), typed)}
                />
              ) : (
                <ExerciseRow
                  exercise={row.exercise}
                  about={words.about(row.exercise)}
                  order={picked.findIndex(({ id }) => id === row.exercise.id)}
                  numbered={superset}
                  disabled={full}
                  onPress={() => toggle(row.exercise)}
                />
              )
            }
          />
          {superset && missing === 0 && (
            <>
              <SchemeFields
                value={shownSetup}
                onChange={(next) => setSetup({ ...shownSetup, ...next })}
              />
              <RestChoice
                compact
                title={t("restRound")}
                value={shownSetup.restSeconds}
                onChange={(restSeconds) => setSetup({ ...shownSetup, restSeconds })}
              />
            </>
          )}
          <SpokenText className="text-sm text-muted-foreground">{hint}</SpokenText>
          <View className="flex-row">
            <Button
              large
              label={t(superset ? "addSupersetCount" : "addCount", { count: picked.length })}
              disabled={picked.length === 0 || missing > 0}
              onPress={() => (superset ? onAddSuperset(picked, shownSetup) : onAdd(picked, typed))}
            />
          </View>
        </>
      )}
    </Sheet>
  );
}

function Filter<T extends string>({
  title,
  all,
  options,
  value,
  onChange,
}: {
  title: string;
  all: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="text-sm font-semibold text-foreground">
        {title}
      </Text>
      <Chips<T | null>
        label={title}
        options={[{ value: null, label: all }, ...options]}
        value={value}
        onChange={onChange}
      />
    </View>
  );
}

function CreateRow({ name, onPress }: { name: string; onPress: () => void }) {
  const t = useTranslations("Editor");
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="mt-2 min-h-14 flex-row items-center gap-3 rounded-xl border border-dashed border-border px-4 py-2 active:opacity-80"
    >
      <Plus size={20} color={colors.primary} />
      <Text className="flex-1 text-base font-semibold text-primary">
        {name ? t("create", { name }) : t("createNew")}
      </Text>
    </Pressable>
  );
}

function ExerciseRow({
  exercise,
  about,
  order,
  numbered,
  disabled,
  onPress,
}: {
  exercise: ExerciseOption;
  about: string;
  /** Its place among the ones picked, -1 when it isn't. */
  order: number;
  numbered: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const t = useTranslations("Editor");
  const colors = useColors();
  const on = order >= 0;
  const off = disabled && !on;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on, disabled: off }}
      disabled={off}
      onPress={onPress}
      className={`mt-1 min-h-14 flex-row items-center gap-3 rounded-xl border px-3 py-2 active:opacity-80 ${
        on ? "border-primary bg-primary/10" : "border-transparent"
      } ${off ? "opacity-50" : ""}`}
    >
      <View
        className={`size-7 items-center justify-center rounded-lg border ${
          on ? "border-primary bg-primary" : "border-input"
        }`}
      >
        {on &&
          (numbered ? (
            <Text className="text-sm font-bold text-primary-foreground">{order + 1}</Text>
          ) : (
            <Check size={18} strokeWidth={3} color={colors["primary-foreground"]} />
          ))}
      </View>
      <View className="flex-1">
        <Text className="text-base font-semibold text-foreground">{exercise.name}</Text>
        <Text numberOfLines={1} className="text-sm text-muted-foreground">
          {about}
        </Text>
      </View>
      {exercise.isCustom && (
        <Text className="text-sm font-medium text-muted-foreground">{t("yours")}</Text>
      )}
    </Pressable>
  );
}
