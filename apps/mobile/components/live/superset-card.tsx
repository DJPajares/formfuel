import {
  formatDuration,
  type LoadUnit,
  supersetRangeOf,
  supersetRounds,
  toDisplayLoad,
} from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import type { LiveExercise, LiveSet } from "../../lib/live-model";
import { useColors } from "../colors";
import { clock, useWords } from "./words";

/**
 * The superset the open exercise is in (PRD §9.1): its exercises done back to back, the round in
 * progress, and every round's sets. A tap on an exercise or a set opens it.
 */
export function SupersetCard({
  exercises,
  focus,
  unit,
  onOpen,
}: {
  exercises: readonly LiveExercise[];
  focus: number;
  unit: LoadUnit;
  onOpen: (index: number, set?: LiveSet) => void;
}) {
  const t = useTranslations("Live");
  const range = supersetRangeOf(
    exercises.map((exercise) => exercise.planned),
    focus,
  );
  if (!range) return null;
  const members = exercises.slice(range.start, range.end + 1);
  const rounds = supersetRounds(members.map(({ sets }) => sets.map((set) => set.done !== null)));
  const { current } = rounds;
  const openNow = ({ sets }: LiveExercise) => current !== null && sets[current]?.done === null;
  // The open exercise while it has a set left this round, otherwise the first one that has.
  const upNow = openNow(exercises[focus]!) ? exercises[focus] : members.find(openNow);
  // The last one holds the round's rest.
  const { restSeconds, activeRest } = members.at(-1)!.planned;
  const letter = members[0]!.tag?.slice(0, -1) ?? "";
  return (
    <View className="gap-3 rounded-2xl border border-border bg-surface p-3.5 md:p-4">
      <View className="flex-row items-start gap-3">
        <View className="flex-1 gap-0.5">
          <Text accessibilityRole="header" className="text-lg font-bold text-foreground md:text-xl">
            {t("supersetTitle", { letter })}
          </Text>
          <Text className="text-sm text-muted-foreground">
            {restSeconds > 0
              ? t(activeRest ? "supersetHintRestActive" : "supersetHintRest", {
                  time: clock(restSeconds),
                })
              : t("supersetHintNoRest")}
          </Text>
        </View>
        <View className="items-end gap-1.5">
          <Text className="text-sm font-bold text-foreground">
            {current === null
              ? t("supersetRoundsDone")
              : t("supersetRound", { number: current + 1, count: rounds.count })}
          </Text>
          <View className="flex-row gap-1">
            {rounds.complete.map((complete, round) => (
              <View
                key={round}
                className={`h-1.5 w-4 rounded-full ${
                  complete ? "bg-success" : round === current ? "bg-primary" : "bg-surface-raised"
                }`}
              />
            ))}
          </View>
        </View>
      </View>

      <View className="gap-3 md:flex-row md:gap-6">
        <View
          accessibilityLabel={t("supersetMembers", { letter })}
          className="md:flex-share md:self-start"
        >
          {/* A rail through them: done back to back, in this order. */}
          <View className="absolute top-6 bottom-6 left-[21px] w-0.5 bg-primary/40" />
          {members.map((member) => (
            <Member
              key={member.index}
              member={member}
              shown={member.index === focus}
              state={
                current !== null && member.sets[current]?.done
                  ? "done"
                  : member === upNow
                    ? "next"
                    : null
              }
              onPress={() => onOpen(member.index)}
            />
          ))}
        </View>
        <View className="gap-2 border-t border-border pt-3 md:flex-share md:border-t-0 md:border-l md:pt-0 md:pl-4">
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="flex-row gap-2"
          >
            <Text className="w-14 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {t("supersetRoundHeading")}
            </Text>
            {members.map((member) => (
              <Text
                key={member.index}
                className="flex-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
              >
                {member.tag}
              </Text>
            ))}
          </View>
          {rounds.complete.map((_, round) => (
            <View key={round} className="flex-row items-center gap-2">
              <Text
                accessibilityElementsHidden
                importantForAccessibility="no"
                className={`w-14 text-sm font-semibold ${
                  round === current ? "text-primary" : "text-muted-foreground"
                }`}
              >
                {round + 1}
              </Text>
              {members.map((member) => (
                <Cell
                  key={member.index}
                  member={member}
                  round={round}
                  next={round === current && member === upNow}
                  unit={unit}
                  onOpen={onOpen}
                />
              ))}
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

function Member({
  member: { tag, name },
  shown,
  state,
  onPress,
}: {
  member: LiveExercise;
  /** The one open below. */
  shown: boolean;
  /** Its set of this round is done, or is the one to do now. */
  state: "done" | "next" | null;
  onPress: () => void;
}) {
  const t = useTranslations("Live");
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ selected: shown }}
      onPress={onPress}
      className={`min-h-12 flex-row items-center gap-3 rounded-xl px-1.5 py-1.5 active:opacity-80 ${
        shown ? "bg-surface-raised/70" : ""
      }`}
    >
      {/* Solid under the tint, so the rail doesn't show through. */}
      <View className="size-8 shrink-0 overflow-hidden rounded-full bg-surface">
        <View
          className={`flex-1 items-center justify-center ${
            state === "done"
              ? "bg-success/15"
              : state === "next"
                ? "bg-primary"
                : "bg-surface-raised"
          }`}
        >
          <Text
            maxFontSizeMultiplier={1.2}
            className={`text-sm font-bold ${
              state === "done"
                ? "text-success"
                : state === "next"
                  ? "text-primary-foreground"
                  : "text-muted-foreground"
            }`}
          >
            {tag}
          </Text>
        </View>
      </View>
      <View className="flex-1">
        <Text
          className={`text-base font-semibold ${
            state === "done" && !shown ? "text-muted-foreground" : "text-foreground"
          }`}
        >
          {name}
        </Text>
        {state && (
          <Text
            className={`text-sm font-medium ${state === "done" ? "text-success" : "text-primary"}`}
          >
            {t(state === "done" ? "supersetDoneThisRound" : "supersetUpNow")}
          </Text>
        )}
      </View>
      {state === "done" && <Check size={20} color={colors.success} style={{ flexShrink: 0 }} />}
    </Press>
  );
}

/** One exercise's set in a round: what was logged, or that it is up now. */
function Cell({
  member,
  round,
  next,
  unit,
  onOpen,
}: {
  member: LiveExercise;
  round: number;
  next: boolean;
  unit: LoadUnit;
  onOpen: (index: number, set: LiveSet) => void;
}) {
  const t = useTranslations("Live");
  const words = useWords(unit);
  const set = member.sets[round];
  // It has fewer sets than the others.
  if (!set) return <View className="flex-1" />;
  const { reps, loadKg, durationSeconds } = set.values;
  // The unit is known from the rest of the screen, so the cell stays short.
  const value =
    member.mode === "duration"
      ? formatDuration(durationSeconds ?? 0)
      : member.mode === "reps" || loadKg <= 0
        ? t("prRepsValue", { reps })
        : t("supersetCellValue", { load: words.number(toDisplayLoad(loadKg, unit)), reps });
  const status = set.done ? value : next ? t("supersetUpNow") : t("supersetNotYetLabel");
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={t("supersetCellLabel", {
        round: round + 1,
        tag: member.tag ?? "",
        name: member.name,
        status,
      })}
      onPress={() => onOpen(member.index, set)}
      className={`min-h-12 flex-1 justify-center rounded-lg px-2 py-1 active:opacity-80 ${
        set.done
          ? "bg-success/10"
          : next
            ? "border border-primary bg-surface-raised"
            : "bg-surface-raised/60"
      }`}
    >
      <Text
        className={`text-sm font-semibold ${
          set.done ? "text-success" : next ? "text-primary" : "text-muted-foreground"
        }`}
      >
        {set.done || next ? status : t("supersetNotYet")}
      </Text>
    </Press>
  );
}
