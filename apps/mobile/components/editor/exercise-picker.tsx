import {
  DEFAULT_SUPERSET_SETUP,
  type ExerciseOption,
  type GymStatus,
  matchSuperset,
  nameFromQuery,
  parseQuickAdd,
  type QuickAddInput,
  searchExercises,
  statusAt,
  type SupersetSetup,
  WORKOUT_LIMITS,
} from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import Layers from "lucide-react-native/icons/layers";
import Plus from "lucide-react-native/icons/plus";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { type Availability, sortByGym, useClientAvailability } from "../../lib/availability";
import type { Library } from "../../lib/exercises";
import { AvailableAtText } from "../available-at";
import { Button, IconButton } from "../button";
import { Choices } from "../choices";
import { useColors } from "../colors";
import { INPUT } from "../field";
import { MuscleThumb } from "../muscle-figure";
import { Sheet } from "../sheet";
import { ExerciseFilterFields, Filter, NO_FILTERS } from "./exercise-filters";
import { RestChoice } from "./exercise-sheet";
import { SchemeFields } from "./scheme-fields";
import { useExerciseWords, usePlanWords } from "./words";
import { SpokenText } from "../spoken-text";

export type PickMode = "single" | "superset";

type Row =
  | { key: string; kind: "heading"; text: string }
  | { key: string; kind: "exercise"; exercise: ExerciseOption }
  | { key: string; kind: "create" }
  /** Typed as "bench + row". */
  | { key: string; kind: "superset"; exercises: ExerciseOption[] };

/** Finds exercises and adds several at once, one by one or as a superset (PRD §6.1). */
export function ExercisePicker({
  library: { exercises, recentIds },
  clientId,
  room,
  initialMode,
  joining,
  onAdd,
  onAddSuperset,
  onCreate,
  onClose,
}: {
  library: Library;
  /** Whose workout it is, to show which of their gyms have an exercise. */
  clientId: string | null;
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
  const words = useExerciseWords();
  const plan = usePlanWords();
  const availability = useClientAvailability(clientId);
  const [text, setText] = useState("");
  const [mode, setMode] = useState(initialMode);
  const [by, setBy] = useState(NO_FILTERS);
  const [gymId, setGymId] = useState<string | null>(null);
  const gym = availability?.gyms.find(({ id }) => id === gymId) ?? null;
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
  const filters = Object.values(by).filter(Boolean).length;
  const narrowed = filters + (gym ? 1 : 0);

  const rows = useMemo((): Row[] => {
    const list = (section: string, items: readonly ExerciseOption[]) =>
      // At a gym: what they can do there first, what they can't last.
      sortByGym(items, availability, gym).map((exercise): Row => ({
        key: `${section}:${exercise.id}`,
        kind: "exercise",
        exercise,
      }));
    const pair = canSuperset ? matchSuperset(exercises, typed.query, words) : null;
    if (pair) {
      if (pair.exercises && pair.exercises.length <= room) {
        return [{ key: "superset", kind: "superset", exercises: pair.exercises }];
      }
      const problem = pair.exercises
        ? t("typedSupersetNoRoom", { count: room })
        : t("typedSupersetNoMatch", { name: pair.missing });
      return [{ key: "no-superset", kind: "heading", text: problem }];
    }
    const found = searchExercises(exercises, typed.query, words, by);
    if (typed.query || filters > 0) {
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
  }, [
    exercises,
    recentIds,
    typed.query,
    by,
    filters,
    words,
    t,
    canSuperset,
    room,
    availability,
    gym,
  ]);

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
          variant={filtering || narrowed > 0 ? "secondary" : "ghost"}
          label={t("filters", { count: narrowed })}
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
            {availability && availability.gyms.length > 0 && (
              <Filter
                title={t("gym")}
                any={t("gymAny")}
                options={availability.gyms.map(({ id, name }) => ({ value: id, label: name }))}
                value={gym?.id ?? null}
                onChange={setGymId}
              />
            )}
            <ExerciseFilterFields value={by} onChange={setBy} />
          </ScrollView>
          <View className="flex-row gap-3">
            <Button
              variant="outline"
              label={t("clearFilters")}
              disabled={narrowed === 0}
              onPress={() => {
                setBy(NO_FILTERS);
                setGymId(null);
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
            extraData={[picked, availability, gym]}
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
              ) : row.kind === "superset" ? (
                <SupersetRow
                  names={row.exercises.map(({ name }) => name).join(" + ")}
                  onPress={() => onAddSuperset(row.exercises, shownSetup)}
                />
              ) : (
                <ExerciseRow
                  exercise={row.exercise}
                  about={words.about(row.exercise)}
                  availability={availability}
                  atGym={gym && statusAt(availability?.of(row.exercise.id), gym.id)}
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

/** The exercises typed as one superset, added with a tap. */
function SupersetRow({ names, onPress }: { names: string; onPress: () => void }) {
  const t = useTranslations("Editor");
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="mt-2 min-h-14 flex-row items-center gap-3 rounded-xl border border-primary/60 bg-primary/10 px-4 py-3 active:opacity-80"
    >
      <Layers size={20} color={colors.primary} style={{ flexShrink: 0 }} />
      <View className="flex-1">
        <Text className="text-base font-semibold text-foreground">
          {t("typedSuperset", { names })}
        </Text>
        <Text className="text-sm text-muted-foreground">{t("typedSupersetHint")}</Text>
      </View>
    </Pressable>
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
  availability,
  atGym,
  order,
  numbered,
  disabled,
  onPress,
}: {
  exercise: ExerciseOption;
  about: string;
  availability: Availability | undefined;
  /** Whether the gym picked has it, null when none is. */
  atGym: GymStatus | null;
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
      <MuscleThumb exercise={exercise} />
      <View className="flex-1">
        <Text className="text-base font-semibold text-foreground">{exercise.name}</Text>
        <Text numberOfLines={1} className="text-sm text-muted-foreground">
          {about}
        </Text>
        <AvailableAtText availability={availability} exerciseId={exercise.id} />
      </View>
      {(atGym === "yes" || atGym === "no") && (
        <Text
          className={`text-sm font-medium ${atGym === "yes" ? "text-primary" : "text-warning"}`}
        >
          {t(atGym === "yes" ? "gymYes" : "gymNo")}
        </Text>
      )}
      {exercise.isCustom && (
        <Text className="text-sm font-medium text-muted-foreground">{t("yours")}</Text>
      )}
    </Pressable>
  );
}
