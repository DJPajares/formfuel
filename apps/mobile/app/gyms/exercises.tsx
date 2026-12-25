import { isUnset } from "@formfuel/shared";
import { router } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { useState } from "react";
import { FlatList, Text, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import { GymChips, useGymWords } from "../../components/available-at";
import { RAIL_WIDTH } from "../../components/breakpoints";
import { IconButton } from "../../components/button";
import { LoadState } from "../../components/calendar/load-state";
import { Choices } from "../../components/choices";
import { useExerciseWords } from "../../components/editor/words";
import { INPUT } from "../../components/field";
import { Frame } from "../../components/screen";
import { Section } from "../../components/section";
import { useAccount } from "../../lib/account";
import { type Availability, saveGymSets, useAvailabilityAnswer } from "../../lib/availability";
import { useScrollbar } from "../../lib/use-scrollbar";

/** Every exercise in the client's plans and history, with the gyms that have it (PRD §7). */
export default function GymExercisesScreen() {
  const t = useTranslations("AvailableAt");
  const tGyms = useTranslations("Gyms");
  const insets = useSafeAreaInsets();
  const bar = useScrollbar();
  const columns = useWindowDimensions().width >= RAIL_WIDTH ? 2 : 1;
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
      <View className="flex-row items-center gap-2">
        <IconButton
          icon={ChevronLeft}
          label={tGyms("title")}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/gyms"))}
        />
        <Text accessibilityRole="header" className="flex-1 text-2xl font-bold text-foreground">
          {t("pageTitle")}
        </Text>
      </View>
      <Text className="text-base text-muted-foreground">{t("pageDescription")}</Text>
      {!data && <LoadState answer={answer} error={t("loadFailed")} />}
      {data && !ready && (
        <Section
          title={t(data.gyms.length === 0 ? "noGymsTitle" : "emptyTitle")}
          body={t(data.gyms.length === 0 ? "noGymsBody" : "emptyBody")}
        />
      )}
      {ready && (
        <View className="gap-4">
          <View className="flex-row">
            <TextInput
              accessibilityLabel={t("searchPlaceholder")}
              placeholder={t("searchPlaceholder")}
              value={query}
              autoCorrect={false}
              returnKeyType="search"
              onChangeText={setQuery}
              className={`${INPUT} min-w-0 flex-1`}
            />
          </View>
          <Choices
            label={t("filterLabel")}
            options={[
              { value: "all", label: t("filterAll", { count: exercises.length }) },
              { value: "unset", label: t("filterUnset", { count: unset.length }) },
            ]}
            value={scope}
            onChange={setScope}
          />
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
      <FlatList
        {...bar}
        // The number of columns can't change in a list that is already shown.
        key={columns}
        className="flex-1"
        contentContainerClassName="w-full max-w-5xl self-center px-4 pt-4 md:px-8"
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        data={ready ? shown : []}
        keyExtractor={(exercise) => exercise.exerciseId}
        numColumns={columns}
        columnWrapperStyle={columns > 1 && { marginHorizontal: -6 }}
        initialNumToRender={8}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={top}
        renderItem={({ item }) => (
          <View className={columns > 1 ? "w-1/2 p-1.5" : "pb-2.5"}>
            <ExerciseCard availability={data!} exercise={item} />
          </View>
        )}
      />
    </Frame>
  );
}

function ExerciseCard({
  availability,
  exercise: { exerciseId, name, primaryMuscles },
}: {
  availability: Availability;
  exercise: Availability["exercises"][number];
}) {
  const t = useTranslations("AvailableAt");
  const words = useExerciseWords();
  const gymWords = useGymWords();
  const { account } = useAccount();
  const { gyms } = availability;
  const sets = availability.of(exerciseId);
  const unset = isUnset(sets);
  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-4">
      <View className="gap-0.5">
        <Text className="text-base font-semibold text-card-foreground">{name}</Text>
        <Text className={`text-sm ${unset ? "text-warning" : "text-muted-foreground"}`}>
          {unset
            ? t("notSet")
            : sets!.gymIds.length === 0
              ? gymWords(gyms, sets)
              : words.muscles(primaryMuscles)}
        </Text>
      </View>
      <GymChips
        gyms={gyms}
        sets={sets}
        name={name}
        onChange={(next) => saveGymSets(account.id, exerciseId, next, sets)}
      />
    </View>
  );
}
