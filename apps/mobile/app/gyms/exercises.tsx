import { isUnset, setGym } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import { useState } from "react";
import { FlatList, View } from "react-native";
import { Text } from "../../components/text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import { GymChips, useGymWords } from "../../components/available-at";
import { useBeside } from "../../components/breakpoints";
import { LoadState } from "../../components/calendar/load-state";
import { Chips } from "../../components/chips";
import { useColors } from "../../components/colors";
import { useExerciseWords } from "../../components/editor/words";
import { BackLink, PageTitle } from "../../components/page-title";
import { Frame } from "../../components/screen";
import { ScrollShadow, useScrollShadow } from "../../components/scroll-shadow";
import { Press } from "../../components/press";
import { SearchField } from "../../components/search-field";
import { Section } from "../../components/section";
import { useAccount } from "../../lib/account";
import { type Availability, saveGymSets, useAvailabilityAnswer } from "../../lib/availability";
import { useScrollbar } from "../../lib/use-scrollbar";

/** Every exercise in the client's plans and history, with the gyms that have it (PRD §7). */
export default function GymExercisesScreen() {
  const t = useTranslations("AvailableAt");
  const insets = useSafeAreaInsets();
  const bar = useScrollbar();
  const shadow = useScrollShadow();
  const beside = useBeside();
  const answer = useAvailabilityAnswer();
  const { data } = answer;
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"all" | "unset">("all");
  const exercises = data?.exercises ?? [];
  const unset = exercises.filter((exercise) => isUnset(data?.of(exercise.exerciseId)));
  const needle = query.trim().toLowerCase();
  const shown = (scope === "all" ? exercises : unset).filter((exercise) =>
    exercise.name.toLowerCase().includes(needle),
  );
  const ready = data && data.gyms.length > 0 && exercises.length > 0;

  const top = (
    <View className="gap-3 pb-3">
      <BackLink label={t("backToSettings")} to="/settings" />
      <PageTitle title={t("pageTitle")} description={t("pageDescription")} />
      {!data && <LoadState answer={answer} error={t("loadFailed")} />}
      {data && !ready && (
        <Section
          title={t(data.gyms.length === 0 ? "noGymsTitle" : "emptyTitle")}
          body={t(data.gyms.length === 0 ? "noGymsBody" : "emptyBody")}
        />
      )}
      {ready && (
        <View className="gap-4">
          <View className="gap-2.5 md:flex-row md:items-center">
            <View className="flex-row md:flex-share">
              <SearchField
                round
                label={t("searchPlaceholder")}
                placeholder={t("searchPlaceholder")}
                value={query}
                onChange={setQuery}
              />
            </View>
            <Chips
              label={t("filterLabel")}
              options={[
                { value: "all", label: t("filterAll", { count: exercises.length }) },
                { value: "unset", label: t("filterUnset", { count: unset.length }) },
              ]}
              value={scope}
              onChange={setScope}
            />
          </View>
          {shown.length === 0 && (
            <Text className="py-4 text-base text-muted-foreground">
              {t(scope === "unset" && !needle ? "allSet" : "noMatch")}
            </Text>
          )}
        </View>
      )}
    </View>
  );

  return (
    <Frame>
      <ScrollShadow shadow={shadow} size={48} className="flex-1">
        <FlatList
          {...bar}
          {...shadow.scrollProps}
          className="flex-1"
          contentContainerClassName="w-full max-w-3xl self-center px-4 pt-4 md:px-8"
          contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
          data={ready ? shown : []}
          keyExtractor={(exercise) => exercise.exerciseId}
          initialNumToRender={8}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListHeaderComponent={
            <>
              {top}
              {beside && ready && shown.length > 0 && <GymColumns gyms={data.gyms} />}
            </>
          }
          renderItem={({ item, index }) =>
            beside ? (
              <ExerciseLine
                availability={data!}
                exercise={item}
                last={index === shown.length - 1}
              />
            ) : (
              <View className="pb-2">
                <ExerciseCard availability={data!} exercise={item} />
              </View>
            )
          }
        />
      </ScrollShadow>
    </Frame>
  );
}

type Row = { availability: Availability; exercise: Availability["exercises"][number] };

/** "Not set", "Not at Home" when no gym is known to have it, otherwise its muscles. */
function Status({ availability, exercise, end = false }: Row & { end?: boolean }) {
  const t = useTranslations("AvailableAt");
  const words = useExerciseWords();
  const gymWords = useGymWords();
  const sets = availability.of(exercise.exerciseId);
  const unset = isUnset(sets);
  return (
    <Text
      className={`text-xs ${end ? "max-w-1/2 text-right" : ""} ${unset ? "text-warning" : "text-muted-foreground"}`}
    >
      {unset
        ? t("notSet")
        : sets!.gymIds.length === 0
          ? gymWords(availability.gyms, sets)
          : words.muscles(exercise.primaryMuscles)}
    </Text>
  );
}

/** On tablets and wider, the gyms are columns with a box to tick for each exercise. */
function GymColumns({ gyms }: { gyms: Availability["gyms"] }) {
  const t = useTranslations("AvailableAt");
  return (
    <View className="flex-row items-center rounded-t-2xl border border-border bg-surface-raised px-4 py-3">
      <Text className="flex-1 text-sm font-medium text-muted-foreground">
        {t("exerciseColumn")}
      </Text>
      {gyms.map((gym) => (
        <Text
          key={gym.id}
          numberOfLines={2}
          className="w-24 text-center text-sm font-medium text-muted-foreground"
        >
          {gym.name}
        </Text>
      ))}
    </View>
  );
}

function ExerciseLine({ availability, exercise, last }: Row & { last: boolean }) {
  const t = useTranslations("AvailableAt");
  const colors = useColors();
  const { account } = useAccount();
  const { exerciseId, name } = exercise;
  const { gyms } = availability;
  const sets = availability.of(exerciseId);
  return (
    <View
      className={`flex-row items-center border-x border-b border-border bg-card px-4 py-1.5 ${
        last ? "rounded-b-2xl" : ""
      }`}
    >
      <View className="flex-1 pr-3">
        <Text className="text-base font-medium text-card-foreground">{name}</Text>
        <Status availability={availability} exercise={exercise} />
      </View>
      {gyms.map((gym) => {
        const on = sets?.gymIds.includes(gym.id) ?? false;
        const next = () =>
          setGym(
            sets,
            gym.id,
            !on,
            gyms.map(({ id }) => id),
          );
        return (
          <View key={gym.id} className="w-24 items-center">
            <Press
              accessibilityRole="checkbox"
              accessibilityLabel={t("cellLabel", { name, gym: gym.name })}
              accessibilityState={{ checked: on }}
              onPress={() => void saveGymSets(account.id, exerciseId, next(), sets)}
              className={`size-12 items-center justify-center rounded-xl border active:opacity-80 ${
                on ? "border-primary bg-primary" : "border-border dark:border-input"
              }`}
            >
              {on && <Check size={20} color={colors["primary-foreground"]} />}
            </Press>
          </View>
        );
      })}
    </View>
  );
}

function ExerciseCard({ availability, exercise }: Row) {
  const { account } = useAccount();
  const { exerciseId, name } = exercise;
  const sets = availability.of(exerciseId);
  return (
    <View className="gap-2.5 rounded-4xl bg-card px-4 py-3">
      <View className="flex-row items-baseline justify-between gap-3">
        <Text className="shrink text-base font-semibold text-card-foreground">{name}</Text>
        <Status end availability={availability} exercise={exercise} />
      </View>
      <GymChips
        gyms={availability.gyms}
        sets={sets}
        name={name}
        onChange={(next) => saveGymSets(account.id, exerciseId, next, sets)}
      />
    </View>
  );
}
