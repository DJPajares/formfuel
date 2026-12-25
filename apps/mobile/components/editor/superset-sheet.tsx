import {
  changeSuperset,
  type PlanExerciseDraft,
  sharedSupersetScheme,
  splitSuperset,
  type SupersetScheme,
  withScheme,
  WORKOUT_LIMITS,
} from "@formfuel/shared";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Plus from "lucide-react-native/icons/plus";
import Unlink from "lucide-react-native/icons/unlink";
import { useState } from "react";
import { Switch, View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { Press } from "../press";
import { Button } from "../button";
import { useColors } from "../colors";
import { MuscleThumb } from "../muscle-figure";
import { Sheet, SheetBody } from "../sheet";
import { RestChoice } from "./exercise-sheet";
import { SchemeFields } from "./scheme-fields";

/** A superset's exercises in order, the sets and rest they share, and splitting it up. */
export function SupersetSheet({
  letter,
  members,
  room,
  update,
  onEdit,
  onAdd,
  onSplit,
  onClose,
}: {
  letter: string;
  members: readonly PlanExerciseDraft[];
  /** How many more exercises the workout can hold. */
  room: number;
  update: (updater: (list: PlanExerciseDraft[]) => PlanExerciseDraft[]) => void;
  onEdit: (exerciseId: string) => void;
  onAdd: () => void;
  onSplit: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("Editor");
  const colors = useColors();
  const shared = sharedSupersetScheme(members);
  const [same, setSame] = useState(shared !== null);
  const first = members[0]!;
  const scheme: SupersetScheme = shared ?? {
    rounds: first.sets.length || 3,
    repMin: first.sets[0]?.repMin || 8,
    repMax: first.sets[0]?.repMax || 12,
  };
  const change = (edit: (item: PlanExerciseDraft) => PlanExerciseDraft) =>
    update((list) => changeSuperset(list, first.id, edit));
  // From the sets as they were: typing "10" passes 1 round, which must not lose the others' loads.
  const [before] = useState(() => new Map(members.map(({ id, sets }) => [id, sets])));
  const setScheme = (next: SupersetScheme) =>
    change((item) => withScheme({ ...item, sets: before.get(item.id) ?? item.sets }, next));
  return (
    <Sheet
      title={t("superset", { letter })}
      description={t("supersetHint")}
      closeLabel={t("closeSuperset")}
      onClose={onClose}
    >
      <SheetBody>
        {members.map((item, index) => (
          <Press
            key={item.id}
            accessibilityRole="button"
            onPress={() => onEdit(item.id)}
            className="min-h-14 flex-row items-center gap-3 rounded-xl border border-border px-4 py-2 active:opacity-80"
          >
            <Text className="text-base font-bold text-primary">
              {t("supersetTag", { letter, position: index + 1 })}
            </Text>
            <MuscleThumb exercise={item.exercise} />
            <Text className="flex-1 text-base font-semibold text-foreground">
              {item.exercise.name}
            </Text>
            <ChevronRight size={20} color={colors["muted-foreground"]} />
          </Press>
        ))}
        {room > 0 && members.length < WORKOUT_LIMITS.superset && (
          <View className="flex-row">
            <Button
              variant="outline"
              icon={Plus}
              label={t("supersetAdd", { letter })}
              onPress={onAdd}
            />
          </View>
        )}
        <View className="min-h-12 flex-row items-center gap-3">
          <View className="flex-1">
            <Text className="text-base text-foreground">{t("sameSets")}</Text>
            <Text className="text-sm text-muted-foreground">
              {t(same ? "sameSetsHint" : "differentSets")}
            </Text>
          </View>
          <Switch
            accessibilityLabel={t("sameSets")}
            value={same}
            onValueChange={(next) => {
              setSame(next);
              if (next && !shared) setScheme(scheme);
            }}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.foreground}
          />
        </View>
        {same && <SchemeFields value={scheme} onChange={setScheme} />}
        <RestChoice
          title={t("restRound")}
          value={members.at(-1)!.restSeconds}
          onChange={(restSeconds) => change((item) => ({ ...item, restSeconds }))}
        />
      </SheetBody>
      <View className="flex-row">
        <Button
          variant="outline"
          icon={Unlink}
          label={t("split")}
          onPress={() => {
            update((list) => splitSuperset(list, first.id));
            onSplit();
          }}
        />
      </View>
    </Sheet>
  );
}
