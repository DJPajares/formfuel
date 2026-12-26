import {
  formatDuration,
  type LoadUnit,
  supersetRangeOf,
  supersetRounds,
  toDisplayLoad,
} from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import { View } from "react-native";
import { useTranslations } from "use-intl";
import type { LiveExercise } from "../../lib/live-model";
import { useColors } from "../colors";
import { Press } from "../press";
import { Text } from "../text";
import { clock, useWords } from "./words";

/**
 * The superset the open exercise is in (PRD §9.1): its exercises done back to back, with what is
 * logged of each, and the rounds done. A tap on an exercise shows its sets below.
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
  onOpen: (index: number) => void;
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
    <View className="gap-2 rounded-4xl bg-card px-3 pt-[18px] pb-3 md:flex-row md:gap-6 md:px-4 md:pb-4">
      <View className="gap-1 px-1.5 md:w-2/5 md:shrink">
        <View className="flex-row items-center justify-between gap-3">
          <Text
            accessibilityRole="header"
            className="shrink text-lg leading-tight font-semibold text-card-foreground"
          >
            {t("supersetTitle", { letter })}
          </Text>
          <Text className="text-base font-semibold text-card-foreground">
            {current === null
              ? t("supersetRoundsDone")
              : t("supersetRound", { number: current + 1, count: rounds.count })}
          </Text>
        </View>
        <View className="flex-row gap-1 py-1">
          {rounds.complete.map((complete, round) => (
            <View
              key={round}
              className={`h-1.5 flex-1 rounded-full ${
                complete ? "bg-success" : round === current ? "bg-primary/35" : "bg-surface-raised"
              }`}
            />
          ))}
        </View>
        <Text className="text-sm text-muted-foreground">
          {restSeconds > 0
            ? t(activeRest ? "supersetHintRestActive" : "supersetHintRest", {
                time: clock(restSeconds),
              })
            : t("supersetHintNoRest")}
        </Text>
      </View>
      <View
        accessibilityLabel={t("supersetMembers", { letter })}
        className="gap-2 md:w-3/5 md:shrink"
      >
        {members.map((member) => (
          <Member
            key={member.index}
            member={member}
            unit={unit}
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
    </View>
  );
}

function Member({
  member: { tag, name, mode, sets },
  unit,
  shown,
  state,
  onPress,
}: {
  member: LiveExercise;
  unit: LoadUnit;
  /** The one open below. */
  shown: boolean;
  /** Its set of this round is done, or is the one to do now. */
  state: "done" | "next" | null;
  onPress: () => void;
}) {
  const t = useTranslations("Live");
  const words = useWords(unit);
  const colors = useColors();
  const logged = sets.flatMap(({ key, done, values: { loadKg, reps, durationSeconds } }) =>
    !done
      ? []
      : {
          key,
          // The unit is known from the rest of the screen, so it stays short.
          text:
            mode === "duration"
              ? formatDuration(durationSeconds ?? 0)
              : mode === "reps" || loadKg <= 0
                ? t("prRepsValue", { reps })
                : t("setChipValue", { load: words.number(toDisplayLoad(loadKg, unit)), reps }),
        },
  );
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ selected: shown }}
      accessibilityLabel={[
        `${tag ?? ""} ${name}`.trim(),
        ...logged.map(({ text }) => text),
        ...(state ? [t(state === "done" ? "supersetDoneThisRound" : "supersetUpNow")] : []),
      ].join(", ")}
      onPress={onPress}
      className={`min-h-12 flex-row items-center gap-3 rounded-2xl px-2 py-2 active:opacity-80 ${
        shown ? "bg-surface-raised" : ""
      }`}
    >
      <View
        className={`size-9 shrink-0 items-center justify-center rounded-full ${
          state === "done"
            ? "bg-success/15"
            : state === "next"
              ? "bg-primary"
              : shown
                ? "bg-surface"
                : "bg-surface-raised"
        }`}
      >
        <Text
          maxFontSizeMultiplier={1.2}
          className={`text-sm font-bold ${
            state === "done"
              ? "text-foreground"
              : state === "next"
                ? "text-primary-foreground"
                : "text-muted-foreground"
          }`}
        >
          {tag}
        </Text>
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="text-base leading-tight font-semibold text-foreground">{name}</Text>
        {logged.length > 0 && (
          <View className="flex-row flex-wrap gap-x-3">
            {logged.map(({ key, text }) => (
              <Text
                key={key}
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-sm text-muted-foreground"
              >
                {text}
              </Text>
            ))}
          </View>
        )}
      </View>
      {state === "done" ? (
        <Check size={20} color={colors.success} style={{ flexShrink: 0 }} />
      ) : (
        state === "next" && (
          <Text className="shrink-0 text-sm font-semibold text-primary">{t("supersetUpNow")}</Text>
        )
      )}
    </Press>
  );
}
