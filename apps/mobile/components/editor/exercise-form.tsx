import {
  closeMatch,
  EQUIPMENT,
  type Equipment,
  EXERCISE_CATEGORIES,
  EXERCISE_LIMITS,
  type ExerciseCategory,
  type ExerciseOption,
  type Muscle,
  MUSCLES,
} from "@formfuel/shared";
import { type ReactNode, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { createExercise } from "../../lib/exercises";
import { Button } from "../button";
import { Chips, MultiChips } from "../chips";
import { Field, FieldError } from "../field";
import { Sheet, SheetBody } from "../sheet";
import { useExerciseWords } from "./words";

/** The coach's own exercise, saved for them and added to the workout (PRD §7.1). */
export function ExerciseForm({
  initialName,
  options,
  onUse,
  onCreated,
  onClose,
}: {
  initialName: string;
  options: readonly ExerciseOption[];
  /** One they already have, picked instead of a new one. */
  onUse: (exercise: ExerciseOption) => void;
  onCreated: (exercise: ExerciseOption) => void;
  onClose: () => void;
}) {
  const t = useTranslations("ExerciseForm");
  const words = useExerciseWords();
  const { account } = useAccount();
  const [name, setName] = useState(initialName);
  const [category, setCategory] = useState<ExerciseCategory>("strength");
  const [equipment, setEquipment] = useState<Equipment>();
  const [primary, setPrimary] = useState<Muscle[]>([]);
  const [secondary, setSecondary] = useState<Muscle[] | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  /** What there was before the first try, once one failed. */
  const before = useRef<ReadonlySet<string> | null>(null);

  const similar = closeMatch(name, options);
  const muscles = MUSCLES.map((value) => ({ value, label: words.muscle(value) }));

  async function save() {
    setChecked(true);
    const trimmed = name.trim();
    if (!trimmed || !equipment || primary.length === 0 || busy) return;
    setBusy(true);
    setFailed(false);
    const known = new Set(options.map(({ id }) => id));
    try {
      const exercise = await createExercise(
        account.id,
        {
          name: trimmed,
          category,
          equipment,
          primaryMuscles: primary,
          secondaryMuscles: secondary ?? [],
          defaultCues: [],
          videoUrl: null,
        },
        before.current,
      );
      onCreated(exercise);
    } catch {
      before.current ??= known;
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <Sheet
      title={t("title")}
      description={t("body")}
      closeLabel={t("close")}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <SheetBody>
        <View className="flex-row">
          <Field
            label={t("name")}
            value={name}
            maxLength={EXERCISE_LIMITS.name}
            returnKeyType="done"
            invalid={checked && !name.trim()}
            onChangeText={setName}
          />
        </View>
        {checked && !name.trim() && <FieldError>{t("nameRequired")}</FieldError>}
        {similar && (
          <View className="flex-row">
            <Button
              variant="outline"
              label={t("useInstead", { name: similar.name })}
              disabled={busy}
              onPress={() => onUse(similar)}
            />
          </View>
        )}
        <Group title={t("category")}>
          <Chips
            label={t("category")}
            options={EXERCISE_CATEGORIES.map((value) => ({ value, label: words.category(value) }))}
            value={category}
            onChange={setCategory}
          />
        </Group>
        <Group title={t("equipment")} error={checked && !equipment ? t("equipmentRequired") : null}>
          <Chips
            label={t("equipment")}
            options={EQUIPMENT.map((value) => ({ value, label: words.equipment(value) }))}
            value={equipment}
            onChange={setEquipment}
          />
        </Group>
        <Group
          title={t("primary")}
          error={checked && primary.length === 0 ? t("primaryRequired") : null}
        >
          <MultiChips
            label={t("primary")}
            options={muscles}
            values={primary}
            onChange={(next) => {
              setPrimary(next);
              setSecondary((last) => last && last.filter((muscle) => !next.includes(muscle)));
            }}
          />
        </Group>
        {secondary === null ? (
          <View className="flex-row">
            <Button variant="ghost" label={t("addSecondary")} onPress={() => setSecondary([])} />
          </View>
        ) : (
          <Group title={t("secondary")}>
            <MultiChips
              label={t("secondary")}
              options={muscles.filter(({ value }) => !primary.includes(value))}
              values={secondary}
              onChange={setSecondary}
            />
          </Group>
        )}
      </SheetBody>
      {failed && <FieldError>{t("failed")}</FieldError>}
      <View className="flex-row">
        <Button
          large
          label={t(busy ? "saving" : "save")}
          disabled={busy}
          onPress={() => void save()}
        />
      </View>
    </Sheet>
  );
}

function Group({
  title,
  error,
  children,
}: {
  title: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <View className="gap-2 pt-1">
      <Text accessibilityRole="header" className="text-sm font-medium text-foreground">
        {title}
      </Text>
      {error && <FieldError>{error}</FieldError>}
      {children}
    </View>
  );
}
